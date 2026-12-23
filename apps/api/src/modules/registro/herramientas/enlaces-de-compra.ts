import { debeIrPorBanco, exito, ORIGEN_COMPROBANTE, rechazo, referenciaDeComprobante, type Aviso, type ErrorDeRespuesta, type PagoDeCompraDto } from '@capaz/shared';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { raizDeFamilia } from '../domain/correccion.js';
import { comprobanteDeReferencia, esPagoDeCompra, sentidoDelPago } from '../domain/enlace-de-compra.js';
import { verComprobante, vigenteDeCadena, type Comprobante } from '../repositories/comprobantes.repository.js';
import { deudaVivaPorOrigen } from '../repositories/deudas.repository.js';
import { movimientoVivoDeOrigen, verMovimiento, vigenteDeFamilia } from '../repositories/movimientos.repository.js';
import { ID_DE_EJEMPLO, MODULO, propietarioDe, rechazoDe } from './comun.js';
import { codigoDe, codigoDeLaDeuda } from './mapeo.js';

// El pago de una compra anotada en Comprobantes. La compra, su pago y su entrada al almacén son operaciones separadas (cada una
// con su herramienta): aquí se comprueba que el pago no se anote dos veces y se lee cuál es.

type Rechazo = { ok: false; error: ErrorDeRespuesta };

/** El egreso con que nació la compra (se anotó desde un movimiento) o el que se anotó después para pagarla, aunque se haya corregido. */
async function egresoDeLaCompra(tx: Transaccion, ctx: ContextoDeEmpresa, c: Comprobante): Promise<PagoDeCompraDto | null> {
  const origen = c.origenTipo === 'movimiento' && c.origenId ? await verMovimiento(tx, ctx, c.origenId, null) : null;
  const vivo = (origen ? await vigenteDeFamilia(tx, ctx, raizDeFamilia(origen)) : null) ?? (await movimientoVivoDeOrigen(tx, ctx, referenciaDeComprobante(c.primeroId ?? c.id)));
  const m = vivo ? await verMovimiento(tx, ctx, vivo.id, null) : null;
  if (!m || m.tipo !== 'egreso') return null;
  return { clase: 'egreso', id: m.id, codigo: codigoDe(m), fecha: m.fecha, montoCentimos: m.montoCentimos, pagadoCentimos: m.montoCentimos, saldoCentimos: 0, venceEn: null };
}

/** El pago vigente de una compra, al contado o al crédito; `null` si todavía no se anotó. */
export async function pagoDeLaCompra(tx: Transaccion, ctx: ContextoDeEmpresa, c: Comprobante): Promise<PagoDeCompraDto | null> {
  const egreso = await egresoDeLaCompra(tx, ctx, c);
  if (egreso) return egreso;
  const d = await deudaVivaPorOrigen(tx, ctx, ORIGEN_COMPROBANTE, c.primeroId ?? c.id);
  if (!d) return null;
  return { clase: 'deuda', id: d.id, codigo: codigoDeLaDeuda(d), fecha: d.fecha, montoCentimos: d.totalCentimos, pagadoCentimos: d.abonadoCentimos, saldoCentimos: d.totalCentimos - d.abonadoCentimos, venceEn: d.venceEn };
}

/** ¿Se puede anotar este pago para esa compra? Existe, es una compra vigente y no tiene otro pago. Deja la compra tomada hasta el final. */
async function revisarCompra(tx: Transaccion, ctx: ContextoDeEmpresa, primeroId: string | null, tipo: string): Promise<Rechazo | null> {
  const sentido = sentidoDelPago(tipo);
  if (!sentido.ok) return rechazoDe(sentido);
  const compra = primeroId ? await vigenteDeCadena(tx, ctx, primeroId) : null;
  if (!compra) return rechazo('no_encontrado', 'No existe esa compra o está anulada.');
  if (compra.sentido !== 'compra') return rechazo('argumentos_invalidos', 'Ese comprobante es de una venta: aquí solo se anota el pago de una compra.');
  return pagoRepetido(await pagoDeLaCompra(tx, ctx, compra));
}

/** Uno solo por compra: si ya hay, se dice cuál. */
function pagoRepetido(previo: PagoDeCompraDto | null): Rechazo | null {
  if (!previo) return null;
  return rechazo('conflicto', previo.clase === 'egreso' ? `Esa compra ya se pagó con el egreso ${previo.codigo}.` : `Esa compra ya quedó por pagar en ${previo.codigo}: abona ahí.`, [{ id: previo.id, nombre: previo.codigo }]);
}

/** Para el egreso: `null` si no es el pago de una compra o si se puede anotar. */
export const revisarEgresoDeCompra = (tx: Transaccion, ctx: ContextoDeEmpresa, origenRef: string | null | undefined, tipo: string) =>
  esPagoDeCompra(origenRef) ? revisarCompra(tx, ctx, comprobanteDeReferencia(origenRef), tipo) : Promise.resolve(null);

/** Al sacar un egreso de la papelera: solo estorba otro pago vivo de la misma compra. Si la compra se anuló, el dinero igual salió. */
export async function revisarRestauracionDeEgreso(tx: Transaccion, ctx: ContextoDeEmpresa, origenRef: string | null): Promise<Rechazo | null> {
  const primeroId = comprobanteDeReferencia(origenRef);
  const compra = primeroId ? await vigenteDeCadena(tx, ctx, primeroId) : null;
  return compra ? pagoRepetido(await pagoDeLaCompra(tx, ctx, compra)) : null;
}

/** Para la deuda: `null` si no nace de una compra o si se puede anotar. */
export const revisarDeudaDeCompra = (tx: Transaccion, ctx: ContextoDeEmpresa, origen: { tipo?: string | undefined; id?: string | undefined }, tipo: string) =>
  origen.tipo === ORIGEN_COMPROBANTE ? revisarCompra(tx, ctx, comprobanteDeReferencia(referenciaDeComprobante(origen.id ?? '')), tipo) : Promise.resolve(null);

/** Una compra pagada en efectivo por un monto que debió ir por banco: se guarda igual (ya pasó) y se avisa. */
export const avisosDeBancarizacion = (origenRef: string | null | undefined, medioDePago: string, montoCentimos: number): Aviso[] =>
  esPagoDeCompra(origenRef) && medioDePago === 'efectivo' && debeIrPorBanco(montoCentimos)
    ? [{ codigo: 'pago_sin_bancarizar', nivel: 'comercial', mensaje: 'Desde S/ 2,000 (o US$ 500) la compra se paga por banco: en efectivo se pierden el gasto y el crédito fiscal. Consúltalo con tu contador.' }]
    : [];

/** Al anular una compra con pago vivo: el pago no se anula solo. */
export async function avisosDeEnlacesVivos(tx: Transaccion, ctx: ContextoDeEmpresa, c: Comprobante): Promise<Aviso[]> {
  const pago = c.sentido === 'compra' ? await pagoDeLaCompra(tx, ctx, c) : null;
  return pago ? [{ codigo: 'pago_sigue_vivo', nivel: 'comercial', mensaje: `Su pago ${pago.codigo} sigue anotado, y también lo que haya entrado al almacén: si la compra no existió, anúlalos aparte.` }] : [];
}

export const comprobanteEnlacesVer = definirHerramienta('comprobante_enlaces_ver', {
  modulo: MODULO,
  permiso: 'registro:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Ver cómo se pagó una compra',
    paraQueSirve: 'Dice si una compra anotada en Comprobantes ya tiene su pago: el egreso si fue al contado, o la deuda por pagar con su saldo si fue al crédito. También da el identificador con que se enlaza su entrada al almacén.',
    cuandoUsarla: 'Antes de anotar el pago o la entrada de una compra, para no anotarlos dos veces.',
    campos: [{ nombre: 'id', queSeAnota: 'Identificador del comprobante de compra.', ejemplo: ID_DE_EJEMPLO }],
    ejemploTecleado: 'cómo se pagó la boleta B001-45',
    ejemploHablado: 'ya se pagó esa boleta',
    erroresComunes: ['No existe ese comprobante.', 'Es un comprobante de venta: lo que te deben está en el pedido o en Por cobrar.'],
    relacionadas: ['comprobantes_listar', 'movimiento_registrar', 'deuda_crear', 'existencias_recibir'],
  },
  async ejecutar({ id }, ctx, tx) {
    const fila = await verComprobante(tx, ctx, id);
    const propietario = propietarioDe(ctx);
    if (!fila || (propietario !== null && fila.comprobante.creadoPor !== propietario)) return rechazo('no_encontrado', 'No existe ese comprobante.');
    if (fila.comprobante.sentido !== 'compra') return rechazo('argumentos_invalidos', 'Ese comprobante es de una venta.');
    return exito({ comprobanteId: id, primeroId: fila.comprobante.primeroId ?? id, pago: await pagoDeLaCompra(tx, ctx, fila.comprobante) });
  },
});
