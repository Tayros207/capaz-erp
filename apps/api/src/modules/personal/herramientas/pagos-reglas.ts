import { formatearSoles, type MedioDePagoAlPersonal } from '@capaz/shared';
import { siguienteNumero } from '../../../core/correlativos/siguiente-numero.js';
import { emitir } from '../../../core/eventos/emisor.js';
import type { ContextoDeHerramienta } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { codigoDeAdelanto } from '../domain/adelanto.js';
import { CLAVE_DE_PAGO_AL_PERSONAL, codigoDePagoAlPersonal, ordenarLineas, saldoDeAdelanto, totalesDelPago, type LineaDePago } from '../domain/pago.js';
import { adelantosPorId, bloquearAdelantos } from '../repositories/adelantos.repository.js';
import { adelantosDelPago, anularPago, insertarPago, marcarPagado, verPago, type FilaDePago } from '../repositories/pagos.repository.js';
import { datosDeSaldo } from './mapeo.js';

// Reglas de los pagos que necesitan leer la base: el saldo de los adelantos que un pago descuenta.

export const CONFIRMA_LOS_ANTERIORES = 'Ese adelanto existía antes de usar Pagos: primero confirma el paso «Adelantos anteriores».';

/**
 * Comprueba, con las filas ya bloqueadas, que cada adelanto que el pago descuenta sea de esa persona, siga vivo, esté
 * confirmado (nunca uno anterior sin confirmar) y tenga saldo. `yaContado`: el pago ya existe y sus líneas ya cuentan
 * como descontado (al pagar); si no, se suman a lo descontado (al preparar). Devuelve el motivo del rechazo o `null`.
 */
export async function comprobarAdelantos(
  tx: Transaccion,
  ctx: ContextoDeHerramienta,
  colaboradorId: string,
  lineas: ReadonlyArray<{ adelantoId: string | null; montoCentimos: number }>,
  yaContado: boolean,
): Promise<string | null> {
  const pedidos = lineas.flatMap((l) => (l.adelantoId ? [{ id: l.adelantoId, montoCentimos: l.montoCentimos }] : []));
  if (pedidos.length === 0) return null;
  await bloquearAdelantos(tx, ctx, pedidos.map((x) => x.id));
  const porId = new Map((await adelantosPorId(tx, ctx, pedidos.map((x) => x.id))).map((a) => [a.id, a]));
  for (const pedido of pedidos) {
    const a = porId.get(pedido.id);
    if (!a || a.colaboradorId !== colaboradorId) return 'Uno de los adelantos no existe o es de otra persona.';
    const codigo = codigoDeAdelanto(a.anio, a.numero);
    if (a.estado === 'anulado') return `El adelanto ${codigo} está anulado: quítalo del pago.`;
    if (a.saldadoEn) return `El adelanto ${codigo} ya se dio por cerrado: quítalo del pago.`;
    if (a.anteriorSinConfirmar) return CONFIRMA_LOS_ANTERIORES;
    const libre = saldoDeAdelanto(datosDeSaldo(a)) + (yaContado ? pedido.montoCentimos : 0);
    if (pedido.montoCentimos > libre) return `Al adelanto ${codigo} solo le quedan ${formatearSoles(libre)} por descontar.`;
  }
  return null;
}

/**
 * Rehace un pago por pagar sin la línea de ese adelanto: descarta el anterior y crea otro enlazado (los pagos son de
 * solo inserción). Lo usa la anulación de un adelanto. Devuelve el id del nuevo.
 */
export async function rehacerSinAdelanto(tx: Transaccion, ctx: ContextoDeHerramienta, pagoId: string, adelantoId: string): Promise<string | null> {
  const previo = await verPago(tx, ctx, pagoId);
  if (!previo || previo.estado !== 'pendiente') return null;
  if (!(await anularPago(tx, ctx, previo.id, 'pendiente', 'Se anuló un adelanto que este pago descontaba'))) return null;
  const lineas: LineaDePago[] = previo.conceptos
    .filter((c) => c.adelantoId !== adelantoId)
    .map((c) => ({ clase: c.clase as LineaDePago['clase'], montoCentimos: c.montoCentimos, descripcion: c.descripcion, adelantoId: c.adelantoId }));
  const totales = totalesDelPago(previo.baseCentimos, lineas);
  return insertarPago(
    tx,
    ctx,
    { colaboradorId: previo.colaboradorId, periodoDesde: previo.periodoDesde, periodoHasta: previo.periodoHasta, baseCentimos: previo.baseCentimos, ...totales, nota: previo.nota, reemplazaA: previo.id, tipo: previo.tipo as 'periodo' | 'suelto' },
    ordenarLineas(lineas),
  );
}

export type Entrega = { fecha: string; anio: number; medioDePago: MedioDePagoAlPersonal; numeroDeOperacion: string | null };

/**
 * Marca como pagado un pago por pagar YA BLOQUEADO: vuelve a comprobar sus adelantos (entre preparar y pagar uno pudo
 * anularse, cerrarse o agotarse), toma el número al final (si algo falla, la transacción lo devuelve: sin huecos) y avisa
 * a Dinero. Lo comparten pagar uno y pagar a varios. Devuelve el motivo del rechazo o `null`.
 */
export async function entregarPago(tx: Transaccion, ctx: ContextoDeHerramienta, previo: FilaDePago, e: Entrega): Promise<string | null> {
  const adelantos = await comprobarAdelantos(tx, ctx, previo.colaboradorId, await adelantosDelPago(tx, ctx, previo.id), true);
  if (adelantos) return `${adelantos} Prepara el pago de nuevo.`;
  const numero = await siguienteNumero(tx, CLAVE_DE_PAGO_AL_PERSONAL, { anio: e.anio });
  if (!(await marcarPagado(tx, ctx, previo.id, { numero, anio: e.anio, pagadoEl: e.fecha, medioDePago: e.medioDePago, numeroDeOperacion: e.numeroDeOperacion }))) return 'Ese pago ya está pagado.';
  await emitir(tx, 'pago_personal.pagado', { pagoId: previo.id, codigo: codigoDePagoAlPersonal(e.anio, numero), montoCentimos: previo.aPagarCentimos, fecha: e.fecha, medioDePago: e.medioDePago });
  return null;
}
