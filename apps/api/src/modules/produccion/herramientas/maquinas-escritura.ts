import { rechazo } from '@capaz/shared';
import { normalizarNombre } from '../../../core/clientes/domain/normalizacion.js';
import { hoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { actualizarMaquina, insertarMaquina, nombreOcupado, verMaquina } from '../repositories/maquinas.repository.js';
import { MODULO } from './comunes.js';
import { ID_DE_MAQUINA, NOMBRE_REPETIDO, NO_EXISTE_MAQUINA, auditarMaquina, responderMaquina } from './maquinas-comun.js';

const FECHA_FUTURA = 'La fecha no puede ser futura.';
const CAMPOS_DE_MAQUINA = [
  { nombre: 'nombre', queSeAnota: 'Cómo la llaman en el taller.', ejemplo: 'Guillotina' },
  { nombre: 'detalle', queSeAnota: 'Marca, modelo o serie (opcional).', ejemplo: 'Polar 78' },
  { nombre: 'cadaDias', queSeAnota: 'Cada cuántos días le toca mantenimiento (opcional: sin esto no avisa).', ejemplo: '90' },
  { nombre: 'desdeEl', queSeAnota: 'Desde cuándo se cuenta, p. ej. el último mantenimiento (AAAA-MM-DD, opcional: hoy).', ejemplo: '2026-03-01' },
];

export const maquinaDeTallerCrear = definirHerramienta('produccion_maquina_crear', {
  modulo: MODULO,
  permiso: 'produccion:editar',
  criticidad: 'normal',
  idempotente: true,
  ayuda: {
    titulo: 'Anotar una máquina del taller',
    paraQueSirve: 'Registra una máquina y cada cuánto le toca mantenimiento, para que avise en «Mi día».',
    cuandoUsarla: 'La primera vez, por cada máquina que no quieres que se te pase.',
    campos: CAMPOS_DE_MAQUINA,
    ejemploTecleado: 'anotar la guillotina Polar, mantenimiento cada 90 días',
    ejemploHablado: 'agrega la guillotina, le toca cada tres meses',
    erroresComunes: [NOMBRE_REPETIDO, FECHA_FUTURA],
    relacionadas: ['produccion_maquinas_listar', 'produccion_mantenimiento_anotar'],
  },
  auditar: auditarMaquina,
  async ejecutar(args, ctx, tx) {
    const hoy = (await hoyDeLaEmpresa(tx)).dia;
    const desdeEl = args.desdeEl ?? hoy;
    if (desdeEl > hoy) return rechazo('argumentos_invalidos', FECHA_FUTURA);
    const nombreNormalizado = normalizarNombre(args.nombre);
    if (await nombreOcupado(tx, ctx, nombreNormalizado)) return rechazo('conflicto', NOMBRE_REPETIDO);
    const id = await insertarMaquina(tx, ctx, { nombre: args.nombre, nombreNormalizado, detalle: args.detalle || null, cadaDias: args.cadaDias ?? null, desdeEl });
    return id ? responderMaquina(tx, ctx, id) : rechazo('conflicto', NOMBRE_REPETIDO);
  },
});

export const maquinaDeTallerEditar = definirHerramienta('produccion_maquina_editar', {
  modulo: MODULO,
  permiso: 'produccion:editar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Corregir los datos de una máquina',
    paraQueSirve: 'Cambia el nombre, el detalle o cada cuánto le toca. Solo cambia lo que mandas.',
    cuandoUsarla: 'Cuando cambias la periodicidad o escribiste algo mal.',
    campos: [ID_DE_MAQUINA, ...CAMPOS_DE_MAQUINA],
    ejemploTecleado: 'la guillotina ahora cada 120 días',
    ejemploHablado: 'cambia la guillotina a cada cuatro meses',
    erroresComunes: [NO_EXISTE_MAQUINA, NOMBRE_REPETIDO],
    relacionadas: ['produccion_maquina_ver', 'produccion_maquina_archivar'],
  },
  auditar: auditarMaquina,
  async ejecutar(args, ctx, tx) {
    const actual = await verMaquina(tx, ctx, args.id, true);
    if (!actual) return rechazo('no_encontrado', NO_EXISTE_MAQUINA);
    if (args.desdeEl && args.desdeEl > (await hoyDeLaEmpresa(tx)).dia) return rechazo('argumentos_invalidos', FECHA_FUTURA);
    const nombreNormalizado = args.nombre ? normalizarNombre(args.nombre) : undefined;
    if (nombreNormalizado && actual.archivadaEn === null && (await nombreOcupado(tx, ctx, nombreNormalizado, actual.id))) return rechazo('conflicto', NOMBRE_REPETIDO);
    await actualizarMaquina(tx, ctx, actual.id, {
      ...(args.nombre && { nombre: args.nombre, nombreNormalizado }),
      ...(args.detalle !== undefined && { detalle: args.detalle || null }),
      ...(args.cadaDias !== undefined && { cadaDias: args.cadaDias }),
      ...(args.desdeEl && { desdeEl: args.desdeEl }),
    });
    return responderMaquina(tx, ctx, actual.id);
  },
});

export const maquinaDeTallerArchivar = definirHerramienta('produccion_maquina_archivar', {
  modulo: MODULO,
  permiso: 'produccion:editar',
  criticidad: 'normal',
  idempotente: true,
  ayuda: {
    titulo: 'Quitar una máquina que ya no se usa',
    paraQueSirve: 'La saca de la lista y de los avisos. No se borra: su historial queda y se puede recuperar.',
    cuandoUsarla: 'Cuando vendiste o diste de baja la máquina.',
    campos: [ID_DE_MAQUINA],
    ejemploTecleado: 'archivar la plastificadora vieja',
    ejemploHablado: 'quita la plastificadora que vendimos',
    erroresComunes: [NO_EXISTE_MAQUINA],
    relacionadas: ['produccion_maquina_restaurar'],
  },
  auditar: auditarMaquina,
  async ejecutar(args, ctx, tx) {
    const actual = await verMaquina(tx, ctx, args.id, true);
    if (!actual) return rechazo('no_encontrado', NO_EXISTE_MAQUINA);
    if (actual.archivadaEn === null) await actualizarMaquina(tx, ctx, actual.id, { archivadaEn: new Date() });
    return responderMaquina(tx, ctx, actual.id);
  },
});

export const maquinaDeTallerRestaurar = definirHerramienta('produccion_maquina_restaurar', {
  modulo: MODULO,
  permiso: 'produccion:editar',
  criticidad: 'normal',
  idempotente: true,
  ayuda: {
    titulo: 'Recuperar una máquina archivada',
    paraQueSirve: 'La devuelve a la lista y a los avisos.',
    cuandoUsarla: 'Si la archivaste por error o volvió al taller.',
    campos: [ID_DE_MAQUINA],
    ejemploTecleado: 'recuperar la plastificadora',
    ejemploHablado: 'vuelve a poner la plastificadora',
    erroresComunes: [NO_EXISTE_MAQUINA, NOMBRE_REPETIDO],
    relacionadas: ['produccion_maquina_archivar'],
  },
  auditar: auditarMaquina,
  async ejecutar(args, ctx, tx) {
    const actual = await verMaquina(tx, ctx, args.id, true);
    if (!actual) return rechazo('no_encontrado', NO_EXISTE_MAQUINA);
    if (actual.archivadaEn !== null) {
      if (await nombreOcupado(tx, ctx, actual.nombreNormalizado, actual.id)) return rechazo('conflicto', NOMBRE_REPETIDO);
      await actualizarMaquina(tx, ctx, actual.id, { archivadaEn: null });
    }
    return responderMaquina(tx, ctx, actual.id);
  },
});
