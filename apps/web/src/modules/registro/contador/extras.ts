import { ORIGEN_FACTURA_DE_PROVEEDOR, periodoDeComprobante, type CajaDelDiaDto, type ClienteDto, type ComprobanteDto, type DeudaDto, type FacturaDto, type MovimientoDto, type PedidoDeListaDto } from '@capaz/shared';
import { ETIQUETA_DE_DOCUMENTO } from '../../../core/clientes/logica.ts';

// Lo que el contador pide además del dinero: quién es cada uno, los saldos, las ventas y las facturas de compra.
// Lógica pura; la lectura está en `cargar.ts`.

export type SaldoDeCuenta = { cuentaId: string; nombre: string; inicialCentimos: number; finalCentimos: number };

export type Cobro = { abonadoCentimos: number; saldoCentimos: number };

export type Extras = {
  fiscal: { razonSocial: string | null; ruc: string | null } | null;
  /** «RUC 20…» o «DNI 4…» por id de contacto; `null` si no se pudieron leer los contactos. */
  documentos: ReadonlyMap<string, string> | null;
  saldos: readonly SaldoDeCuenta[] | null;
  /** Las ventas del mes. */
  pedidos: readonly PedidoDeListaDto[] | null;
  /** La fecha de cada pedido (de cualquier mes), para saber de cuándo es la venta que se cobró. */
  fechasDePedidos: ReadonlyMap<string, string> | null;
  /** Lo cobrado y lo que falta de cada pedido, según su deuda en Finanzas. */
  cobros: ReadonlyMap<string, Cobro> | null;
  /** Las facturas de Compras con fecha dentro del mes, sin las anuladas. */
  facturas: readonly FacturaDto[] | null;
  /** Las facturas de Compras anuladas, de cualquier fecha: su id y su número («E001-77»). Sirve para avisar de un comprobante que viene de una de ellas. */
  facturasAnuladas: ReadonlyMap<string, string> | null;
  /** Los comprobantes de venta y de compra anotados, anulados incluidos, desde doce meses antes del mes (el plazo para declarar una compra, y para reconocer las facturas de Compras ya anotadas). */
  comprobantes: readonly ComprobanteDto[] | null;
  /** Lo que no pudo entrar en el archivo, dicho en palabras. */
  avisos: readonly string[];
};

export const SIN_EXTRAS: Extras = { fiscal: null, documentos: null, saldos: null, pedidos: null, fechasDePedidos: null, cobros: null, facturas: null, facturasAnuladas: null, comprobantes: null, avisos: [] };

export const documentoDe = (c: Pick<ClienteDto, 'documentoTipo' | 'documentoNumero'>): string =>
  c.documentoTipo && c.documentoNumero ? `${ETIQUETA_DE_DOCUMENTO[c.documentoTipo]} ${c.documentoNumero}` : '';

const dentro = (fecha: string, r: { desde: string; hasta: string }) => fecha >= r.desde && fecha <= r.hasta;

/** Las ventas del mes: pedidos ya confirmados (ni borradores ni cancelados) con fecha dentro del mes. */
export const ventasDelMes = (pedidos: readonly PedidoDeListaDto[], rango: { desde: string; hasta: string }): PedidoDeListaDto[] =>
  pedidos.filter((p) => p.estado !== 'borrador' && p.estado !== 'cancelado' && dentro(p.fecha, rango)).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.codigo.localeCompare(b.codigo));

export const facturasDelMes = (facturas: readonly FacturaDto[], rango: { desde: string; hasta: string }): FacturaDto[] =>
  facturas.filter((f) => !f.anuladoEn && dentro(f.fecha, rango)).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.comprobante.localeCompare(b.comprobante));

/** Las facturas de Compras que se anularon, por id, con su número: de cualquier fecha, porque un comprobante puede declararse meses después. */
export const anuladasDe = (facturas: readonly FacturaDto[]): Map<string, string> => new Map(facturas.filter((f) => f.anuladoEn).map((f) => [f.id, f.comprobante]));

/** En qué mes (`AAAA-MM`) se declara cada factura de Compras que se anotó como comprobante; las que no, se declaran en el mes de su fecha. */
export function periodosDeFacturas(comprobantes: readonly ComprobanteDto[]): Map<string, string> {
  const periodos = new Map<string, string>();
  for (const c of comprobantes) if (c.sentido === 'compra' && c.estado === 'vigente' && c.origenTipo === ORIGEN_FACTURA_DE_PROVEEDOR && c.origenId) periodos.set(c.origenId, periodoDeComprobante(c));
  return periodos;
}

/** Lo que cambió el saldo de una cuenta con estos movimientos (las transferencias también la mueven). */
export const cambioDe = (movimientos: readonly MovimientoDto[], cuentaId: string): number =>
  movimientos.filter((m) => m.cuentaId === cuentaId).reduce((s, m) => s + (m.tipo === 'ingreso' ? m.montoCentimos : -m.montoCentimos), 0);

/**
 * El saldo con que cada cuenta empezó y terminó el mes, a partir de la caja del primer y del último día. Una cuenta
 * archivada puede faltar en uno de los dos: ese saldo se deduce del otro y de los movimientos del mes.
 */
export function saldosDelMes(primero: CajaDelDiaDto, ultimo: CajaDelDiaDto, movimientos: readonly MovimientoDto[]): SaldoDeCuenta[] {
  const alEmpezar = new Map(primero.cuentas.map((c) => [c.cuentaId, c]));
  const alTerminar = new Map(ultimo.cuentas.map((c) => [c.cuentaId, c]));
  return [...new Set([...alEmpezar.keys(), ...alTerminar.keys()])]
    .map((id) => {
      const a = alEmpezar.get(id);
      const z = alTerminar.get(id);
      const cambio = cambioDe(movimientos, id);
      const inicialCentimos = a?.saldoInicialCentimos ?? z!.saldoFinalCentimos - cambio;
      return { cuentaId: id, nombre: (a ?? z)!.nombre, inicialCentimos, finalCentimos: z?.saldoFinalCentimos ?? inicialCentimos + cambio };
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre));
}

/** Por pedido, lo cobrado y lo que falta, sumando sus deudas vivas (una venta corregida conserva su deuda). */
export function cobrosDePedidos(deudas: readonly DeudaDto[]): Map<string, Cobro> {
  const cobros = new Map<string, Cobro>();
  for (const d of deudas) {
    if (d.origenTipo !== 'pedido' || !d.origenId || d.estado === 'anulada') continue;
    const c = cobros.get(d.origenId) ?? { abonadoCentimos: 0, saldoCentimos: 0 };
    cobros.set(d.origenId, { abonadoCentimos: c.abonadoCentimos + d.abonadoCentimos, saldoCentimos: c.saldoCentimos + d.saldoCentimos });
  }
  return cobros;
}

/** Lo que el contador debe saber de una cuenta antes de creerle el saldo. Vacío si no hay nada raro. */
export function notaDeCuenta(cuentaId: string, movimientos: readonly MovimientoDto[], saldo?: SaldoDeCuenta): string {
  const suyos = movimientos.filter((m) => m.cuentaId === cuentaId);
  const notas = [
    suyos.length > 0 && suyos.every((m) => m.origen === 'importacion') ? 'Todo lo del mes vino importado de otro sistema' : '',
    saldo && (saldo.inicialCentimos < 0 || saldo.finalCentimos < 0) ? 'Estuvo en negativo: ese saldo no es dinero real' : '',
  ];
  return notas.filter(Boolean).join(' · ');
}
