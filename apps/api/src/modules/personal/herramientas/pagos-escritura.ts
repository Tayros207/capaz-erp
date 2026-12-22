import { formatearSoles, rechazo, type EstadoDePagoAlPersonal } from '@capaz/shared';
import { hoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { emitir } from '../../../core/eventos/emisor.js';
import { hashCanonico } from '../../../core/herramientas/confirmacion.js';
import { definirHerramienta, type ContextoDeHerramienta } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { codigoDePagoAlPersonal, comprobarFechaDePago, comprobarLineas, ordenarLineas, puedeAnularse, puedeDescartarse, puedePagarse, totalesDelPago, type LineaDePago } from '../domain/pago.js';
import { textoDePeriodo } from '../domain/periodo-de-pago.js';
import { verColaborador } from '../repositories/colaboradores.repository.js';
import { anularPago, bloquearPago, filaDePago, insertarPago, pagoVivoQueSePisa } from '../repositories/pagos.repository.js';
import { COLABORADOR_ID, ID_DE_EJEMPLO, MODULO, NO_EXISTE_COLABORADOR } from './comunes.js';
import { NO_EXISTE_PAGO, auditarPago, responderPago, sinAccesoAPagos } from './pagos-comunes.js';
import { comprobarAdelantos, entregarPago } from './pagos-reglas.js';

// Pagos al personal, escritura: preparar (aún no sale dinero), pagar (mueve dinero, idempotente), descartar y anular
// (crítica). Un pago nunca se edita ni se borra. Los eventos no llevan a la persona; la auditoría no lleva montos.

const ID = { nombre: 'id', queSeAnota: 'Identificador del pago.', ejemplo: ID_DE_EJEMPLO };
const estadoDe = (e: string) => e as EstadoDePagoAlPersonal;

/** Si el pago corrige a otro: uno por pagar se descarta; uno pagado hay que anularlo antes. Devuelve el motivo del rechazo o `null`. */
async function resolverReemplazo(tx: Transaccion, ctx: ContextoDeHerramienta, reemplazaA: string | undefined, colaboradorId: string): Promise<string | null> {
  if (!reemplazaA) return null;
  const previo = await bloquearPago(tx, ctx, reemplazaA);
  if (!previo || previo.colaboradorId !== colaboradorId) return 'El pago que quieres corregir no existe o es de otra persona.';
  if (previo.estado === 'pagado') return 'Ese pago ya se pagó: anúlalo primero, con su motivo, y luego prepara el corregido.';
  if (previo.estado === 'pendiente') await anularPago(tx, ctx, previo.id, 'pendiente', 'Reemplazado por una versión corregida');
  return null;
}

export const pagoPersonalPreparar = definirHerramienta('pago_personal_preparar', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:pagos',
  criticidad: 'normal',
  idempotente: true,
  ayuda: {
    titulo: 'Preparar el pago de una persona',
    paraQueSirve: 'Deja listo, sin pagar todavía, lo que se le va a entregar a una persona por un período: lo que le toca, más los extras, menos los descuentos (adelantos, faltas u otros). No mueve dinero.',
    cuandoUsarla: 'Antes de pagar, o para guardar el pago y entregarlo otro día. Para cambiar uno ya preparado, prepáralo de nuevo indicando a cuál reemplaza.',
    campos: [
      COLABORADOR_ID,
      { nombre: 'desde', queSeAnota: 'Primer día del período (AAAA-MM-DD).', ejemplo: '2026-12-14' },
      { nombre: 'hasta', queSeAnota: 'Último día del período.', ejemplo: '2026-12-20' },
      { nombre: 'baseCentimos', queSeAnota: 'Lo que le toca por el período, en céntimos.', ejemplo: '35000' },
      { nombre: 'conceptos', queSeAnota: 'Extras (bono, horas_extra, movilidad, otro_extra) y descuentos (adelanto con su adelantoId, falta, tardanza, dano, retencion, otro_descuento), cada uno con su monto.', ejemplo: '[{"clase":"adelanto","adelantoId":"…","montoCentimos":5000}]' },
      { nombre: 'reemplazaA', queSeAnota: 'El pago que este corrige (opcional).', ejemplo: ID_DE_EJEMPLO },
      { nombre: 'tipo', queSeAnota: 'periodo (lo normal) o suelto: un pago aparte, de un solo día, con su motivo en nota.', ejemplo: 'periodo' },
      { nombre: 'nota', queSeAnota: 'Una nota; en un pago suelto es obligatoria: por qué se paga.', ejemplo: 'Bono por la campaña' },
    ],
    ejemploTecleado: 'prepara el pago de Rosa de esta semana, 350 soles menos su adelanto de 50',
    ejemploHablado: 'deja listo el pago de Rosa de esta semana',
    erroresComunes: ['Ya hay un pago de esa persona que cubre esas fechas.', 'Los descuentos superan lo que le toca.', 'Al adelanto solo le queda una parte por descontar.', 'Ese adelanto existía antes de usar Pagos: primero confirma el paso «Adelantos anteriores».'],
    relacionadas: ['pagos_personal_periodo', 'pago_personal_pagar', 'pago_personal_descartar'],
  },
  auditar: auditarPago,
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    // La fila de la persona se bloquea: dos pagos suyos a la vez se turnan.
    const colaborador = await verColaborador(tx, ctx, args.colaboradorId, { bloquear: true });
    if (!colaborador) return rechazo('no_encontrado', NO_EXISTE_COLABORADOR);
    if (colaborador.archivadoEn) return rechazo('conflicto', 'El colaborador está archivado: restáuralo para pagarle.');
    const lineas: LineaDePago[] = args.conceptos.map((c) => ({ clase: c.clase, montoCentimos: c.montoCentimos, descripcion: c.descripcion?.trim() || null, adelantoId: c.adelantoId ?? null }));
    const sumas = comprobarLineas(args.baseCentimos, lineas);
    if (!sumas.ok) return rechazo('argumentos_invalidos', sumas.motivo);
    const reemplazo = await resolverReemplazo(tx, ctx, args.reemplazaA, colaborador.id);
    if (reemplazo) return rechazo('conflicto', reemplazo);
    // Un pago suelto (un bono, lo último de quien se va) no es de un período: no choca con los de período.
    const pisa = args.tipo === 'suelto' ? null : await pagoVivoQueSePisa(tx, ctx, colaborador.id, args.desde, args.hasta);
    if (pisa) return rechazo('conflicto', `Ya hay un pago de esa persona que cubre esas fechas (${textoDePeriodo({ desde: pisa.periodoDesde, hasta: pisa.periodoHasta })}).`);
    const adelantos = await comprobarAdelantos(tx, ctx, colaborador.id, lineas, false);
    if (adelantos) return rechazo('conflicto', adelantos);
    const id = await insertarPago(
      tx,
      ctx,
      { colaboradorId: colaborador.id, periodoDesde: args.desde, periodoHasta: args.hasta, baseCentimos: args.baseCentimos, ...totalesDelPago(args.baseCentimos, lineas), nota: args.nota?.trim() || null, reemplazaA: args.reemplazaA ?? null, tipo: args.tipo },
      ordenarLineas(lineas),
    );
    return responderPago(tx, ctx, id);
  },
});

export const pagoPersonalPagar = definirHerramienta('pago_personal_pagar', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:pagos',
  criticidad: 'normal',
  idempotente: true,
  mueveDinero: true,
  ayuda: {
    titulo: 'Marcar un pago como pagado',
    paraQueSirve: 'Anota que el pago ya se entregó: fecha de pago, medio (efectivo, Yape, Plin, transferencia) y número de operación. Le da su código (PP-2026-0001) y avisa a Dinero para que proponga el egreso.',
    cuandoUsarla: 'Cuando le entregas el dinero a la persona. Si no indicas fecha, es hoy.',
    campos: [
      ID,
      { nombre: 'fecha', queSeAnota: 'Día en que se pagó (AAAA-MM-DD); no puede ser futuro (opcional).', ejemplo: '2026-12-19' },
      { nombre: 'medioDePago', queSeAnota: 'efectivo, yape, plin, transferencia u otro.', ejemplo: 'efectivo' },
      { nombre: 'numeroDeOperacion', queSeAnota: 'Número de la operación si no fue efectivo (opcional).', ejemplo: '00123456' },
    ],
    ejemploTecleado: 'marca pagado el pago de Rosa, por Yape, operación 00123456',
    ejemploHablado: 'ya le pagué a Rosa en efectivo',
    erroresComunes: ['Ese pago ya está pagado.', 'La fecha de pago no puede ser futura.', 'Un adelanto del pago cambió: prepara el pago de nuevo.'],
    relacionadas: ['pago_personal_preparar', 'pago_personal_ver', 'pago_personal_anular'],
  },
  auditar: auditarPago,
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    const previo = await bloquearPago(tx, ctx, args.id);
    if (!previo) return rechazo('no_encontrado', NO_EXISTE_PAGO);
    const regla = puedePagarse(estadoDe(previo.estado));
    if (!regla.ok) return rechazo('conflicto', regla.motivo);
    const hoy = await hoyDeLaEmpresa(tx);
    const fecha = args.fecha ?? hoy.dia;
    const fechaOk = comprobarFechaDePago(fecha, hoy.dia);
    if (!fechaOk.ok) return rechazo('argumentos_invalidos', fechaOk.motivo);
    const motivo = await entregarPago(tx, ctx, previo, { fecha, anio: hoy.anio, medioDePago: args.medioDePago, numeroDeOperacion: args.numeroDeOperacion?.trim() || null });
    return motivo ? rechazo('conflicto', motivo) : responderPago(tx, ctx, previo.id);
  },
});

export const pagoPersonalDescartar = definirHerramienta('pago_personal_descartar', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:pagos',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Descartar un pago por pagar',
    paraQueSirve: 'Quita un pago que se preparó y todavía no se pagó. No gasta número y los adelantos que descontaba vuelven a quedar por descontar.',
    cuandoUsarla: 'Cuando el pago preparado ya no va. Si ya se pagó, se anula, no se descarta.',
    campos: [ID],
    ejemploTecleado: 'descarta el pago por pagar de Rosa',
    ejemploHablado: 'quita el pago que dejé listo para Rosa',
    erroresComunes: ['Ese pago ya se pagó: para deshacerlo hay que anularlo, con su motivo.'],
    relacionadas: ['pago_personal_preparar', 'pago_personal_anular'],
  },
  auditar: auditarPago,
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    const previo = await bloquearPago(tx, ctx, args.id);
    if (!previo) return rechazo('no_encontrado', NO_EXISTE_PAGO);
    const regla = puedeDescartarse(estadoDe(previo.estado));
    if (!regla.ok) return rechazo('conflicto', regla.motivo);
    if (!(await anularPago(tx, ctx, previo.id, 'pendiente', 'Descartado antes de pagar'))) return rechazo('conflicto', 'Ese pago ya no está por pagar.');
    return responderPago(tx, ctx, previo.id);
  },
});

export const pagoPersonalAnular = definirHerramienta('pago_personal_anular', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:anular',
  criticidad: 'critica',
  ayuda: {
    titulo: 'Anular un pago ya pagado',
    paraQueSirve: 'Deja sin efecto un pago que ya se marcó como pagado. No se borra: queda anulado con su motivo, los adelantos que descontó vuelven a quedar por descontar y Dinero propone deshacer el egreso.',
    cuandoUsarla: 'Cuando un pago se registró mal. Para corregirlo, anúlalo y prepara otro que lo reemplace.',
    campos: [ID, { nombre: 'motivo', queSeAnota: 'Por qué se anula.', ejemplo: 'El monto estaba mal' }],
    ejemploTecleado: 'anular el pago PP-2026-0003 porque el monto estaba mal',
    ejemploHablado: 'anula el pago tres, estaba mal el monto',
    erroresComunes: ['Ese pago todavía no se pagó: descártalo en vez de anularlo.', 'Ese pago ya está anulado.', 'La confirmación venció o el pago cambió: vuelve a pedirla.'],
    relacionadas: ['pago_personal_preparar', 'pagos_personal_listar'],
  },
  auditar: (a, d) => ({ ...auditarPago(a, d), entidadId: a.id }),
  async resumir(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return { ok: false, error: { codigo: 'sin_permiso', mensaje: sinAcceso } };
    const p = await filaDePago(tx, ctx, args.id);
    if (!p) return { ok: false, error: { codigo: 'no_encontrado', mensaje: NO_EXISTE_PAGO } };
    const regla = puedeAnularse(estadoDe(p.estado));
    if (!regla.ok) return { ok: false, error: { codigo: 'conflicto', mensaje: regla.motivo } };
    return {
      ok: true,
      resumen: {
        resumen: `Anularás el pago ${codigoDePagoAlPersonal(p.anio!, p.numero!)} de ${formatearSoles(p.aPagarCentimos)}. Los adelantos que descontó volverán a quedar por descontar. No se puede deshacer.`,
        huella: hashCanonico({ estado: p.estado, aPagarCentimos: p.aPagarCentimos }),
      },
    };
  },
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    const previo = await bloquearPago(tx, ctx, args.id);
    if (!previo) return rechazo('no_encontrado', NO_EXISTE_PAGO);
    const regla = puedeAnularse(estadoDe(previo.estado));
    if (!regla.ok) return rechazo('conflicto', regla.motivo);
    if (!(await anularPago(tx, ctx, previo.id, 'pagado', args.motivo))) return rechazo('conflicto', 'Ese pago ya está anulado.');
    await emitir(tx, 'pago_personal.anulado', { pagoId: previo.id, codigo: codigoDePagoAlPersonal(previo.anio!, previo.numero!) });
    return responderPago(tx, ctx, previo.id);
  },
});
