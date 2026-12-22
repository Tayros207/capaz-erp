import { exito, formatearSoles, rechazo, type DevolucionDeAdelantoDto, type DevolucionRegistradaDto, type MedioDePagoAlPersonal, type Respuesta } from '@capaz/shared';
import { hoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { emitir } from '../../../core/eventos/emisor.js';
import { hashCanonico } from '../../../core/herramientas/confirmacion.js';
import { definirHerramienta, type ContextoDeHerramienta } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { codigoDeAdelanto } from '../domain/adelanto.js';
import { saldoDeAdelanto } from '../domain/pago.js';
import { adelantosPorId, ajustarAdelanto, bloquearAdelantos, type Adelanto } from '../repositories/adelantos.repository.js';
import { anularDevolucion, devolucionesDe, insertarDevolucion, verDevolucion, type Devolucion } from '../repositories/devoluciones.repository.js';
import { ID_DE_EJEMPLO, MODULO, NO_EXISTE_ADELANTO, auditarAdelanto } from './comunes.js';
import { aAdelantoDto, datosDeSaldo } from './mapeo.js';
import { sinAccesoAPagos } from './pagos-comunes.js';
import { CONFIRMA_LOS_ANTERIORES } from './pagos-reglas.js';

// Lo que se le hace a un adelanto después de darlo: cambiarle la cuota, pausarlo y anotar lo que la persona devuelve en
// dinero. Una devolución baja el saldo igual que un descuento; no se edita ni se borra: se anula con su motivo.

const NO_EXISTE_DEVOLUCION = 'No existe esa devolución.';
const ADELANTO_CERRADO = 'Ese adelanto ya se dio por cerrado: su devolución no se puede anular, porque lo devuelto dejaría de contar y la deuda tampoco volvería. Si el dinero no entró, corrígelo en Dinero.';
const ADELANTO_ID = { nombre: 'adelantoId', queSeAnota: 'Identificador del adelanto.', ejemplo: ID_DE_EJEMPLO };

const aDevolucionDto = (f: Devolucion, a: Adelanto): DevolucionDeAdelantoDto => ({
  id: f.id,
  adelantoId: f.adelantoId,
  adelantoCodigo: codigoDeAdelanto(a.anio, a.numero),
  montoCentimos: f.montoCentimos,
  fecha: f.fecha,
  medioDePago: f.medioDePago as MedioDePagoAlPersonal,
  nota: f.nota,
  anulada: f.anuladoEn !== null,
  anuladoEn: f.anuladoEn?.toISOString() ?? null,
  motivoAnulacion: f.motivoAnulacion,
  creadoPor: f.creadoPor,
  creadoEn: f.creadoEn.toISOString(),
});

/** El adelanto, ya bloqueado, si sigue vivo. Devuelve la fila o el rechazo. */
async function adelantoVivo(tx: Transaccion, ctx: ContextoDeHerramienta, id: string): Promise<{ fila: Adelanto } | { codigo: 'no_encontrado' | 'conflicto'; mensaje: string }> {
  await bloquearAdelantos(tx, ctx, [id]);
  const [fila] = await adelantosPorId(tx, ctx, [id]);
  if (!fila) return { codigo: 'no_encontrado', mensaje: NO_EXISTE_ADELANTO };
  if (fila.estado === 'anulado') return { codigo: 'conflicto', mensaje: 'Ese adelanto está anulado.' };
  if (fila.saldadoEn) return { codigo: 'conflicto', mensaje: 'Ese adelanto ya se dio por cerrado.' };
  return { fila };
}

async function responderDevolucion(tx: Transaccion, ctx: ContextoDeHerramienta, id: string): Promise<Respuesta<DevolucionRegistradaDto>> {
  const devolucion = await verDevolucion(tx, ctx, id);
  const [adelanto] = devolucion ? await adelantosPorId(tx, ctx, [devolucion.adelantoId]) : [];
  if (!devolucion || !adelanto) return rechazo('no_encontrado', NO_EXISTE_DEVOLUCION);
  return exito({ devolucion: aDevolucionDto(devolucion, adelanto), adelanto: aAdelantoDto(adelanto) });
}

const auditarDevolucion = (_a: unknown, d: DevolucionRegistradaDto | null) => ({
  entidadTipo: 'devolucion_de_adelanto',
  entidadId: d?.devolucion.id,
  // Sin montos: de qué adelanto es y si quedó anulada.
  ...(d && { resumen: { adelanto: d.devolucion.adelantoCodigo, anulada: d.devolucion.anulada } }),
});

export const adelantoAjustar = definirHerramienta('adelanto_ajustar', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:pagos',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Cambiar la cuota de un adelanto o pausarlo',
    paraQueSirve: 'Cambia cuánto se descuenta de un adelanto en cada pago, o lo pone en pausa para que no se proponga hasta reanudarlo. La deuda no cambia: solo el ritmo.',
    cuandoUsarla: 'Cuando acuerdas con la persona descontarle menos por pago, más rápido, o esperar unas semanas.',
    campos: [
      { nombre: 'id', queSeAnota: 'Identificador del adelanto.', ejemplo: ID_DE_EJEMPLO },
      { nombre: 'cuotaCentimos', queSeAnota: 'Cuánto descontar por pago, en céntimos; null = todo lo que falta en el siguiente pago (opcional).', ejemplo: '5000' },
      { nombre: 'pausado', queSeAnota: 'true lo pausa, false lo reanuda (opcional).', ejemplo: 'true' },
    ],
    ejemploTecleado: 'al adelanto ADE-2026-0004 descuéntale 50 soles por pago',
    ejemploHablado: 'pausa el descuento del adelanto de Rosa',
    erroresComunes: ['Ese adelanto está anulado.', 'Ese adelanto ya se dio por cerrado.', 'La cuota no puede ser mayor que el adelanto.'],
    relacionadas: ['adelantos_listar', 'adelanto_devolucion_registrar'],
  },
  auditar: (a, d) => ({ ...auditarAdelanto(a, d), entidadId: a.id }),
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    const r = await adelantoVivo(tx, ctx, args.id);
    if (!('fila' in r)) return rechazo(r.codigo, r.mensaje);
    if (args.cuotaCentimos != null && args.cuotaCentimos > r.fila.montoCentimos) return rechazo('argumentos_invalidos', 'La cuota no puede ser mayor que el adelanto.');
    if (!(await ajustarAdelanto(tx, ctx, r.fila.id, { cuotaCentimos: args.cuotaCentimos, pausado: args.pausado }))) return rechazo('conflicto', 'Ese adelanto cambió: vuelve a abrirlo.');
    const [fila] = await adelantosPorId(tx, ctx, [r.fila.id]);
    return fila ? exito(aAdelantoDto(fila)) : rechazo('no_encontrado', NO_EXISTE_ADELANTO);
  },
});

export const adelantoDevolucionRegistrar = definirHerramienta('adelanto_devolucion_registrar', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:pagos',
  criticidad: 'normal',
  idempotente: true,
  mueveDinero: true,
  ayuda: {
    titulo: 'Anotar que devolvieron un adelanto',
    paraQueSirve: 'Anota que la persona devolvió en dinero todo o parte de un adelanto, sin esperar a su pago. Baja lo que le falta por descontar y avisa a Dinero para que proponga el ingreso.',
    cuandoUsarla: 'Cuando alguien te devuelve un adelanto en efectivo, Yape o transferencia.',
    campos: [
      ADELANTO_ID,
      { nombre: 'montoCentimos', queSeAnota: 'Cuánto devolvió, en céntimos; no más de lo que falta por descontar.', ejemplo: '5000' },
      { nombre: 'fecha', queSeAnota: 'Día en que lo devolvió (AAAA-MM-DD); no puede ser futuro (opcional: hoy).', ejemplo: '2026-12-19' },
      { nombre: 'medioDePago', queSeAnota: 'efectivo, yape, plin, transferencia u otro.', ejemplo: 'efectivo' },
      { nombre: 'nota', queSeAnota: 'Una nota (opcional).', ejemplo: 'Devolvió la mitad' },
    ],
    ejemploTecleado: 'Rosa devolvió 50 soles del adelanto ADE-2026-0004',
    ejemploHablado: 'Rosa me devolvió cincuenta soles de su adelanto',
    erroresComunes: ['Al adelanto solo le queda una parte por descontar.', 'La fecha no puede ser futura.', 'Ese adelanto existía antes de usar Pagos: primero confirma el paso «Adelantos anteriores».'],
    relacionadas: ['adelanto_devolucion_anular', 'adelanto_devoluciones_listar', 'adelantos_saldar'],
  },
  auditar: auditarDevolucion,
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    const r = await adelantoVivo(tx, ctx, args.adelantoId);
    if (!('fila' in r)) return rechazo(r.codigo, r.mensaje);
    // Igual que un descuento: de un adelanto anterior no se toca nada hasta que alguien confirme que se debe.
    if (r.fila.anteriorSinConfirmar) return rechazo('conflicto', CONFIRMA_LOS_ANTERIORES);
    const hoy = await hoyDeLaEmpresa(tx);
    const fecha = args.fecha ?? hoy.dia;
    if (fecha > hoy.dia) return rechazo('argumentos_invalidos', 'La fecha no puede ser futura.');
    if (fecha < r.fila.fecha) return rechazo('argumentos_invalidos', 'La devolución no puede ser anterior al adelanto.');
    const saldo = saldoDeAdelanto(datosDeSaldo(r.fila));
    if (args.montoCentimos > saldo) return rechazo('conflicto', `Al adelanto ${codigoDeAdelanto(r.fila.anio, r.fila.numero)} solo le quedan ${formatearSoles(saldo)} por descontar.`);
    const fila = await insertarDevolucion(tx, ctx, { adelantoId: r.fila.id, montoCentimos: args.montoCentimos, fecha, medioDePago: args.medioDePago, nota: args.nota?.trim() || null });
    await emitir(tx, 'adelanto.devuelto', { devolucionId: fila.id, adelantoId: r.fila.id, codigo: codigoDeAdelanto(r.fila.anio, r.fila.numero), montoCentimos: fila.montoCentimos, fecha, medioDePago: args.medioDePago });
    return responderDevolucion(tx, ctx, fila.id);
  },
});

export const adelantoDevolucionAnular = definirHerramienta('adelanto_devolucion_anular', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:anular',
  criticidad: 'critica',
  ayuda: {
    titulo: 'Anular una devolución de adelanto',
    paraQueSirve: 'Deja sin efecto una devolución mal anotada. No se borra: queda anulada con su motivo, el adelanto vuelve a deber ese monto y Dinero propone deshacer el ingreso.',
    cuandoUsarla: 'Cuando una devolución se anotó por error o con el monto equivocado.',
    campos: [{ nombre: 'id', queSeAnota: 'Identificador de la devolución.', ejemplo: ID_DE_EJEMPLO }, { nombre: 'motivo', queSeAnota: 'Por qué se anula.', ejemplo: 'El monto estaba mal' }],
    ejemploTecleado: 'anula la devolución del adelanto ADE-2026-0004, el monto estaba mal',
    ejemploHablado: 'anula la devolución que anoté de Rosa',
    erroresComunes: ['Esa devolución ya está anulada.', 'Ese adelanto ya se dio por cerrado: su devolución no se puede anular.', 'La confirmación venció o la devolución cambió: vuelve a pedirla.'],
    relacionadas: ['adelanto_devolucion_registrar', 'adelanto_devoluciones_listar'],
  },
  auditar: (a, d) => ({ ...auditarDevolucion(a, d), entidadId: a.id }),
  async resumir(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return { ok: false, error: { codigo: 'sin_permiso', mensaje: sinAcceso } };
    const v = await verDevolucion(tx, ctx, args.id);
    if (!v) return { ok: false, error: { codigo: 'no_encontrado', mensaje: NO_EXISTE_DEVOLUCION } };
    if (v.anuladoEn) return { ok: false, error: { codigo: 'conflicto', mensaje: 'Esa devolución ya está anulada.' } };
    const [adelanto] = await adelantosPorId(tx, ctx, [v.adelantoId]);
    if (adelanto?.saldadoEn) return { ok: false, error: { codigo: 'conflicto', mensaje: ADELANTO_CERRADO } };
    return { ok: true, resumen: { resumen: `Anularás la devolución de ${formatearSoles(v.montoCentimos)}: el adelanto volverá a deber ese monto. No se puede deshacer.`, huella: hashCanonico({ id: v.id, montoCentimos: v.montoCentimos }) } };
  },
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    const previa = await verDevolucion(tx, ctx, args.id);
    if (!previa) return rechazo('no_encontrado', NO_EXISTE_DEVOLUCION);
    // Primero el adelanto (el mismo candado que usan los pagos), luego la devolución.
    await bloquearAdelantos(tx, ctx, [previa.adelantoId]);
    const [adelanto] = await adelantosPorId(tx, ctx, [previa.adelantoId]);
    if (!adelanto) return rechazo('no_encontrado', NO_EXISTE_ADELANTO);
    // Un adelanto cerrado a mano ya no debe nada: si se anulara la devolución, ese dinero dejaría de contarse como devuelto y tampoco volvería a deberse.
    if (adelanto.saldadoEn) return rechazo('conflicto', ADELANTO_CERRADO);
    if (!(await anularDevolucion(tx, ctx, previa.id, args.motivo))) return rechazo('conflicto', 'Esa devolución ya está anulada.');
    await emitir(tx, 'adelanto.devolucion_anulada', { devolucionId: previa.id, codigo: codigoDeAdelanto(adelanto.anio, adelanto.numero) });
    return responderDevolucion(tx, ctx, previa.id);
  },
});

export const adelantoDevolucionesListar = definirHerramienta('adelanto_devoluciones_listar', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:pagos',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Ver lo devuelto de un adelanto',
    paraQueSirve: 'Lista lo que la persona devolvió en dinero de un adelanto, lo más reciente primero, con las devoluciones anuladas.',
    cuandoUsarla: 'Para revisar cuánto devolvió alguien y cuándo.',
    campos: [ADELANTO_ID],
    ejemploTecleado: 'qué ha devuelto Rosa del adelanto ADE-2026-0004',
    ejemploHablado: 'cuánto me devolvió Rosa de su adelanto',
    erroresComunes: ['No existe ese adelanto.'],
    relacionadas: ['adelanto_devolucion_registrar', 'adelantos_listar'],
  },
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    const [adelanto] = await adelantosPorId(tx, ctx, [args.adelantoId]);
    if (!adelanto) return rechazo('no_encontrado', NO_EXISTE_ADELANTO);
    return exito({ items: (await devolucionesDe(tx, ctx, adelanto.id)).map((f) => aDevolucionDto(f, adelanto)) });
  },
});
