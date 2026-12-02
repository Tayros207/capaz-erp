import { formatearSoles, rechazo } from '@capaz/shared';
import { hoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { hashCanonico } from '../../../core/herramientas/confirmacion.js';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { actualizarMaquina, anularMantenimiento, insertarMantenimiento, verMantenimiento, verMaquina } from '../repositories/maquinas.repository.js';
import { MODULO } from './comunes.js';
import { ID_DE_MAQUINA, NO_EXISTE_MAQUINA, auditarMaquina, responderConHistorial, responderMaquina } from './maquinas-comun.js';

// Parar y reactivar una máquina, anotar lo que se le hizo y anular una anotación equivocada.

const NO_EXISTE_ANOTACION = 'No existe esa anotación.';
const FECHA_FUTURA = 'La fecha no puede ser futura.';

export const maquinaDeTallerParar = definirHerramienta('produccion_maquina_parar', {
  modulo: MODULO,
  permiso: 'produccion:editar',
  criticidad: 'normal',
  idempotente: true,
  ayuda: {
    titulo: 'Marcar que una máquina está parada',
    paraQueSirve: 'Deja a la vista que está fuera de servicio, desde cuándo y por qué, hasta que la reactives.',
    cuandoUsarla: 'Cuando se malogra o se espera un repuesto.',
    campos: [ID_DE_MAQUINA, { nombre: 'motivo', queSeAnota: 'Qué le pasa (opcional).', ejemplo: 'Falla el rodillo' }, { nombre: 'desde', queSeAnota: 'Desde cuándo (AAAA-MM-DD, opcional: hoy).', ejemplo: '2026-03-10' }],
    ejemploTecleado: 'la plastificadora se paró, falla el rodillo',
    ejemploHablado: 'se malogró la plastificadora',
    erroresComunes: [NO_EXISTE_MAQUINA, FECHA_FUTURA],
    relacionadas: ['produccion_maquina_reactivar', 'produccion_mantenimiento_anotar'],
  },
  auditar: auditarMaquina,
  async ejecutar(args, ctx, tx) {
    const actual = await verMaquina(tx, ctx, args.id, true);
    if (!actual || actual.archivadaEn !== null) return rechazo('no_encontrado', NO_EXISTE_MAQUINA);
    const hoy = (await hoyDeLaEmpresa(tx)).dia;
    const desde = args.desde ?? actual.paradaDesde ?? hoy;
    if (desde > hoy) return rechazo('argumentos_invalidos', FECHA_FUTURA);
    await actualizarMaquina(tx, ctx, actual.id, { paradaDesde: desde, motivoParada: args.motivo || null });
    return responderMaquina(tx, ctx, actual.id);
  },
});

export const maquinaDeTallerReactivar = definirHerramienta('produccion_maquina_reactivar', {
  modulo: MODULO,
  permiso: 'produccion:editar',
  criticidad: 'normal',
  idempotente: true,
  ayuda: {
    titulo: 'Marcar que la máquina ya funciona',
    paraQueSirve: 'Quita la marca de parada.',
    cuandoUsarla: 'Cuando vuelve a trabajar.',
    campos: [ID_DE_MAQUINA],
    ejemploTecleado: 'la plastificadora ya funciona',
    ejemploHablado: 'ya arreglaron la plastificadora',
    erroresComunes: [NO_EXISTE_MAQUINA],
    relacionadas: ['produccion_maquina_parar', 'produccion_mantenimiento_anotar'],
  },
  auditar: auditarMaquina,
  async ejecutar(args, ctx, tx) {
    const actual = await verMaquina(tx, ctx, args.id, true);
    if (!actual) return rechazo('no_encontrado', NO_EXISTE_MAQUINA);
    if (actual.paradaDesde !== null) await actualizarMaquina(tx, ctx, actual.id, { paradaDesde: null, motivoParada: null });
    return responderMaquina(tx, ctx, actual.id);
  },
});

export const mantenimientoAnotar = definirHerramienta('produccion_mantenimiento_anotar', {
  modulo: MODULO,
  permiso: 'produccion:editar',
  criticidad: 'normal',
  idempotente: true,
  ayuda: {
    titulo: 'Anotar un mantenimiento o una reparación',
    paraQueSirve: 'Deja escrito qué se le hizo a una máquina. Un mantenimiento (preventivo) vuelve a contar el plazo; una reparación no. El costo solo se anota: el gasto se registra aparte en Finanzas.',
    cuandoUsarla: 'Cuando viene el técnico o se le hace el mantenimiento en el taller.',
    campos: [
      { nombre: 'maquinaId', queSeAnota: 'Identificador de la máquina.', ejemplo: ID_DE_MAQUINA.ejemplo },
      { nombre: 'tipo', queSeAnota: 'preventivo (por defecto) o reparacion.', ejemplo: 'preventivo' },
      { nombre: 'queSeHizo', queSeAnota: 'Lo que se hizo.', ejemplo: 'Cambio de cuchilla y engrase' },
      { nombre: 'fecha', queSeAnota: 'Cuándo (AAAA-MM-DD, opcional: hoy).', ejemplo: '2026-03-10' },
      { nombre: 'costoCentimos', queSeAnota: 'Cuánto costó, en céntimos (opcional).', ejemplo: '15000' },
      { nombre: 'quien', queSeAnota: 'Quién lo hizo (opcional).', ejemplo: 'Técnico de la Polar' },
    ],
    ejemploTecleado: 'hicimos mantenimiento a la guillotina, cambio de cuchilla, 150 soles',
    ejemploHablado: 'anota que hoy afilaron la cuchilla de la guillotina',
    erroresComunes: [NO_EXISTE_MAQUINA, FECHA_FUTURA],
    relacionadas: ['produccion_maquina_ver', 'produccion_mantenimiento_anular'],
  },
  auditar: (a, d) => ({ entidadTipo: 'maquina', entidadId: a.maquinaId, resumen: { tipo: a.tipo, costoCentimos: a.costoCentimos ?? null, proximo: d?.maquina.proximo ?? null } }),
  async ejecutar(args, ctx, tx) {
    const maquina = await verMaquina(tx, ctx, args.maquinaId, true);
    if (!maquina || maquina.archivadaEn !== null) return rechazo('no_encontrado', NO_EXISTE_MAQUINA);
    const hoy = (await hoyDeLaEmpresa(tx)).dia;
    const fecha = args.fecha ?? hoy;
    if (fecha > hoy) return rechazo('argumentos_invalidos', FECHA_FUTURA);
    await insertarMantenimiento(tx, ctx, { maquinaId: maquina.id, fecha, tipo: args.tipo, queSeHizo: args.queSeHizo, costoCentimos: args.costoCentimos ?? null, quien: args.quien || null });
    return responderConHistorial(tx, ctx, maquina.id);
  },
});

export const mantenimientoAnular = definirHerramienta('produccion_mantenimiento_anular', {
  modulo: MODULO,
  permiso: 'produccion:anular',
  criticidad: 'critica',
  ayuda: {
    titulo: 'Anular una anotación de mantenimiento',
    paraQueSirve: 'Marca como anulada una anotación equivocada: sigue visible en el historial, pero ya no cuenta para el plazo.',
    cuandoUsarla: 'Si se anotó en la máquina equivocada o no llegó a hacerse.',
    campos: [{ nombre: 'id', queSeAnota: 'Identificador de la anotación (sale en el historial de la máquina).', ejemplo: '0192f0c4-7b1e-7000-8000-000000000091' }],
    ejemploTecleado: 'anular el último mantenimiento de la guillotina',
    ejemploHablado: 'borra lo que anoté hoy en la guillotina',
    erroresComunes: [NO_EXISTE_ANOTACION],
    relacionadas: ['produccion_maquina_ver'],
  },
  auditar: (a, d) => ({ entidadTipo: 'maquina', entidadId: d?.maquina.id, resumen: { anotacion: a.id } }),
  async resumir(args, ctx, tx) {
    const x = await verMantenimiento(tx, ctx, args.id);
    if (!x) return rechazo('no_encontrado', NO_EXISTE_ANOTACION);
    const costo = x.costoCentimos === null ? '' : ` (${formatearSoles(x.costoCentimos)})`;
    return { ok: true, resumen: { resumen: `¿Anulo la anotación del ${x.fecha.split('-').reverse().join('/')}: «${x.queSeHizo}»${costo}? Quedará tachada en el historial.`, huella: hashCanonico({ id: x.id, anulada: x.anuladoEn !== null }) } };
  },
  async ejecutar(args, ctx, tx) {
    const x = await verMantenimiento(tx, ctx, args.id);
    if (!x) return rechazo('no_encontrado', NO_EXISTE_ANOTACION);
    await anularMantenimiento(tx, ctx, x.id);
    return responderConHistorial(tx, ctx, x.maquinaId);
  },
});
