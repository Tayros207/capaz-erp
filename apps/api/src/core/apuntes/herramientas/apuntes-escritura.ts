import { exito, rechazo } from '@capaz/shared';
import { hoyDeLaEmpresa } from '../../empresas/hoy.js';
import { definirHerramienta } from '../../herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import type { ContextoDeHerramienta } from '../../herramientas/tipos.js';
import { textoOpcional } from '../../clientes/domain/normalizacion.js';
import { diaSiguiente } from '../domain/dias.js';
import { puedeArchivarApunte } from '../domain/archivar.js';
import {
  actualizarApunte,
  bloquearApuntes,
  esMiembro,
  insertarApunte,
  pasarAManana,
  posicionAlFinal,
  posicionJunto,
  registrarEvento,
  verApunte,
  type Apunte,
  type CambiosDeApunte,
} from '../repositories/apuntes.repository.js';
import { ESTA_ARCHIVADO, ID_DE_EJEMPLO, MODULO, NO_EXISTE, auditarApunte, responderApunte } from './apuntes-comunes.js';

// Escribir apuntes. Cada cambio deja su fila en el historial en la misma transacción. Ninguno interpreta el texto: se guarda tal cual.

const NO_ES_MIEMBRO = 'La persona responsable no es miembro de la empresa.';

/** Toma el apunte con candado y comprueba que se pueda cambiar; si no, devuelve el rechazo. */
async function tomar(tx: Transaccion, ctx: ContextoDeHerramienta, id: string): Promise<{ apunte: Apunte } | { rechazo: ReturnType<typeof rechazo> }> {
  const apunte = await verApunte(tx, ctx, id, { bloquear: true });
  if (!apunte) return { rechazo: rechazo('no_encontrado', NO_EXISTE) };
  if (apunte.archivadoEn) return { rechazo: rechazo('conflicto', ESTA_ARCHIVADO) };
  return { apunte };
}

export const apunteCrear = definirHerramienta('apunte_crear', {
  modulo: MODULO,
  permiso: 'agenda:editar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Anotar un apunte',
    paraQueSirve: 'Anota algo para hacer, con una línea basta. Puede llevar día, responsable, etiqueta, pasos (hasta 20) y un enlace a un pedido, cliente, deuda o pago. Queda al final de su día. Lo ve toda la empresa: no anotes claves ni datos bancarios.',
    cuandoUsarla: 'Cuando alguien dice «anota que hay que comprar cartulina el jueves».',
    campos: [
      { nombre: 'titulo', queSeAnota: 'Qué hay que hacer, hasta 200 letras.', ejemplo: 'Comprar cartulina' },
      { nombre: 'dia', queSeAnota: 'Para qué día (opcional; sin él queda sin fecha).', ejemplo: '2026-03-12' },
      { nombre: 'detalle', queSeAnota: 'Más información, hasta 2 000 letras (opcional).', ejemplo: 'Pasar por Papelera Andina antes de las 4' },
      { nombre: 'responsableId', queSeAnota: 'Quién lo tiene a cargo (opcional).', ejemplo: 'usr_123' },
      { nombre: 'etiqueta', queSeAnota: 'Una palabra para agrupar, hasta 30 letras (opcional).', ejemplo: 'compras' },
      { nombre: 'pasos', queSeAnota: 'Lista de {texto, hecho}, hasta 20 (opcional).', ejemplo: '[{"texto":"Llamar al proveedor","hecho":false}]' },
      { nombre: 'enlace', queSeAnota: '{tipo, id} de un pedido, cliente, deuda o pago (opcional).', ejemplo: '{"tipo":"pedido","id":"0192f0c4-7b1e-7000-8000-000000000010"}' },
    ],
    ejemploTecleado: 'anotar para el jueves comprar cartulina',
    ejemploHablado: 'anota que mañana hay que revisar la prueba de color',
    erroresComunes: ['Escribe el apunte.', 'Un apunte admite hasta 20 pasos.', 'La persona responsable no es miembro de la empresa.'],
    relacionadas: ['apuntes_listar', 'apunte_editar', 'apunte_mover'],
  },
  auditar: auditarApunte,
  async ejecutar(args, ctx, tx) {
    if (args.responsableId && !(await esMiembro(tx, args.responsableId))) return rechazo('argumentos_invalidos', NO_ES_MIEMBRO);
    const dia = args.dia ?? null;
    const id = await insertarApunte(tx, ctx, {
      titulo: args.titulo,
      detalle: textoOpcional(args.detalle),
      dia,
      responsableId: args.responsableId ?? null,
      etiqueta: textoOpcional(args.etiqueta),
      pasos: args.pasos,
      enlace: args.enlace ?? null,
      posicion: await posicionAlFinal(tx, ctx, dia),
    });
    await registrarEvento(tx, ctx, id, { accion: 'creado', diaNuevo: dia });
    return responderApunte(tx, ctx, id);
  },
});

export const apunteEditar = definirHerramienta('apunte_editar', {
  modulo: MODULO,
  permiso: 'agenda:editar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Corregir un apunte',
    paraQueSirve: 'Cambia el título, el detalle, el responsable, la etiqueta, los pasos o el enlace de un apunte. Solo cambia lo que indicas; con null o vacío se quita el detalle, el responsable, la etiqueta o el enlace. Los pasos que envías reemplazan a todos los anteriores. El día se cambia con «Mover un apunte».',
    cuandoUsarla: 'Cuando hay que corregir un apunte o marcar un paso como hecho.',
    campos: [
      { nombre: 'id', queSeAnota: 'Identificador del apunte.', ejemplo: ID_DE_EJEMPLO },
      { nombre: 'titulo', queSeAnota: 'Título nuevo (opcional).', ejemplo: 'Comprar cartulina dúplex' },
      { nombre: 'pasos', queSeAnota: 'Todos los pasos, con su estado (opcional).', ejemplo: '[{"texto":"Llamar","hecho":true}]' },
    ],
    ejemploTecleado: 'cambiar el apunte a comprar cartulina dúplex',
    ejemploHablado: 'pon que ese apunte es de Luis',
    erroresComunes: ['Indica al menos un dato que cambiar.', 'Ese apunte está archivado: ya no se cambia.'],
    relacionadas: ['apunte_mover', 'apunte_hecho', 'apuntes_listar'],
  },
  auditar: auditarApunte,
  async ejecutar(args, ctx, tx) {
    const t = await tomar(tx, ctx, args.id);
    if ('rechazo' in t) return t.rechazo;
    if (args.responsableId && !(await esMiembro(tx, args.responsableId))) return rechazo('argumentos_invalidos', NO_ES_MIEMBRO);
    const cambios: CambiosDeApunte = {
      ...(args.titulo !== undefined && { titulo: args.titulo }),
      ...(args.detalle !== undefined && { detalle: textoOpcional(args.detalle) }),
      ...(args.responsableId !== undefined && { responsableId: args.responsableId }),
      ...(args.etiqueta !== undefined && { etiqueta: textoOpcional(args.etiqueta) }),
      ...(args.pasos !== undefined && { pasos: args.pasos }),
      ...(args.enlace !== undefined && { enlace: args.enlace }),
    };
    await actualizarApunte(tx, ctx, t.apunte.id, cambios);
    await registrarEvento(tx, ctx, t.apunte.id, { accion: 'editado' });
    return responderApunte(tx, ctx, t.apunte.id);
  },
});

export const apunteMover = definirHerramienta('apunte_mover', {
  modulo: MODULO,
  permiso: 'agenda:editar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Mover un apunte',
    paraQueSirve: 'Cambia el día de un apunte (o lo deja sin fecha con null) y/o su lugar dentro del día, indicando junto a cuál queda. No cambia el de los demás.',
    cuandoUsarla: 'Cuando se arrastra un apunte a otro día o se reordena el día.',
    campos: [
      { nombre: 'id', queSeAnota: 'Identificador del apunte.', ejemplo: ID_DE_EJEMPLO },
      { nombre: 'dia', queSeAnota: 'Día nuevo, o null para dejarlo sin fecha (opcional; sin él se queda en su día).', ejemplo: '2026-03-13' },
      { nombre: 'despuesDeId', queSeAnota: 'El apunte que quedará justo antes (opcional).', ejemplo: ID_DE_EJEMPLO },
      { nombre: 'antesDeId', queSeAnota: 'El apunte que quedará justo después (opcional).', ejemplo: ID_DE_EJEMPLO },
    ],
    ejemploTecleado: 'pasar el apunte de la cartulina al viernes',
    ejemploHablado: 'mueve ese apunte para el viernes',
    erroresComunes: ['Indica el día o el lugar al que va.', 'El apunte vecino no existe o no está en ese día.', 'Ese apunte está archivado: ya no se cambia.'],
    relacionadas: ['apunte_editar', 'apuntes_pasar_a_manana'],
  },
  auditar: auditarApunte,
  async ejecutar(args, ctx, tx) {
    const t = await tomar(tx, ctx, args.id);
    if ('rechazo' in t) return t.rechazo;
    const dia = args.dia === undefined ? t.apunte.dia : args.dia;
    const lugar = await posicionJunto(tx, ctx, t.apunte.id, dia, { despuesDeId: args.despuesDeId, antesDeId: args.antesDeId });
    if ('motivo' in lugar) return rechazo('conflicto', lugar.motivo);
    await actualizarApunte(tx, ctx, t.apunte.id, { dia, posicion: lugar.posicion });
    await registrarEvento(tx, ctx, t.apunte.id, { accion: 'movido', diaAnterior: t.apunte.dia, diaNuevo: dia });
    return responderApunte(tx, ctx, t.apunte.id);
  },
});

export const apunteHecho = definirHerramienta('apunte_hecho', {
  modulo: MODULO,
  permiso: 'agenda:editar',
  criticidad: 'normal',
  idempotente: true,
  ayuda: {
    titulo: 'Marcar un apunte como hecho',
    paraQueSirve: 'Marca un apunte como hecho (queda con quién y cuándo) o lo vuelve a abrir con hecho en false. Si ya estaba así, no cambia nada.',
    cuandoUsarla: 'Cuando se termina lo anotado, o se marcó por error.',
    campos: [
      { nombre: 'id', queSeAnota: 'Identificador del apunte.', ejemplo: ID_DE_EJEMPLO },
      { nombre: 'hecho', queSeAnota: 'true para marcarlo (por defecto) o false para reabrirlo.', ejemplo: 'true' },
    ],
    ejemploTecleado: 'marcar como hecho lo de la cartulina',
    ejemploHablado: 'ya compré la cartulina',
    erroresComunes: ['Ese apunte está archivado: ya no se cambia.'],
    relacionadas: ['apuntes_listar', 'apunte_editar'],
  },
  auditar: auditarApunte,
  async ejecutar(args, ctx, tx) {
    const t = await tomar(tx, ctx, args.id);
    if ('rechazo' in t) return t.rechazo;
    if ((t.apunte.hechoEn !== null) === args.hecho) return responderApunte(tx, ctx, t.apunte.id);
    await actualizarApunte(tx, ctx, t.apunte.id, { hecho: args.hecho });
    await registrarEvento(tx, ctx, t.apunte.id, { accion: args.hecho ? 'hecho' : 'reabierto' });
    return responderApunte(tx, ctx, t.apunte.id);
  },
});

export const apunteArchivar = definirHerramienta('apunte_archivar', {
  modulo: MODULO,
  permiso: 'agenda:editar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Archivar un apunte',
    paraQueSirve: 'Saca un apunte de la agenda. No se borra: queda en el historial. Solo lo archiva quien lo creó o quien administra la empresa.',
    cuandoUsarla: 'Cuando un apunte ya no sirve o se anotó por error.',
    campos: [{ nombre: 'id', queSeAnota: 'Identificador del apunte.', ejemplo: ID_DE_EJEMPLO }],
    ejemploTecleado: 'archivar el apunte de la cartulina',
    ejemploHablado: 'quita ese apunte, ya no hace falta',
    erroresComunes: ['Solo quien creó el apunte o un administrador puede archivarlo.', 'Ese apunte está archivado: ya no se cambia.'],
    relacionadas: ['apuntes_listar', 'apunte_historial'],
  },
  auditar: auditarApunte,
  async ejecutar(args, ctx, tx) {
    const t = await tomar(tx, ctx, args.id);
    if ('rechazo' in t) return t.rechazo;
    if (!puedeArchivarApunte({ rol: ctx.rol, usuarioId: ctx.usuarioId, creadoPor: t.apunte.creadoPor })) {
      return rechazo('sin_permiso', 'Solo quien creó el apunte o un administrador puede archivarlo.');
    }
    await actualizarApunte(tx, ctx, t.apunte.id, { archivar: true });
    await registrarEvento(tx, ctx, t.apunte.id, { accion: 'archivado', diaAnterior: t.apunte.dia });
    return responderApunte(tx, ctx, t.apunte.id);
  },
});

export const apuntesPasarAManana = definirHerramienta('apuntes_pasar_a_manana', {
  modulo: MODULO,
  permiso: 'agenda:editar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Pasar lo no terminado a mañana',
    paraQueSirve: 'Pasa a mañana todos los apuntes sin hacer de hoy y de días anteriores, al final de mañana y en su mismo orden. Los sin fecha no se tocan. Cada uno deja su movimiento en el historial.',
    cuandoUsarla: 'Al cerrar el día, cuando quedaron cosas sin hacer.',
    campos: [{ nombre: 'soloMios', queSeAnota: 'true para pasar solo los que tengo a mi cargo (opcional).', ejemplo: 'false' }],
    ejemploTecleado: 'pasar a mañana lo que no terminé',
    ejemploHablado: 'pasa lo pendiente para mañana',
    erroresComunes: ['No hay apuntes sin hacer de hoy ni atrasados: no se mueve nada.'],
    relacionadas: ['apuntes_listar', 'apunte_mover'],
  },
  auditar: (_a, d) => ({ entidadTipo: 'apunte', resumen: { movidos: d?.movidos ?? null } }),
  async ejecutar(args, ctx, tx) {
    await bloquearApuntes(tx, ctx);
    const hoy = (await hoyDeLaEmpresa(tx)).dia;
    const manana = diaSiguiente(hoy);
    const movidos = await pasarAManana(tx, ctx, { hoy, manana, soloMios: args.soloMios });
    return exito({ dia: manana, movidos });
  },
});

export const HERRAMIENTAS_DE_ESCRITURA_DE_APUNTES = [apunteCrear, apunteEditar, apunteMover, apunteHecho, apunteArchivar, apuntesPasarAManana];
