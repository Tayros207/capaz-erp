import type { CajaDelDiaDto, ClienteDto, FacturaDto, MovimientoDto, PedidoDeListaDto } from '@capaz/shared';
import { ETIQUETA_DE_DOCUMENTO } from '../../../core/clientes/logica.ts';

// Lo que el contador pide además del dinero: quién es cada uno, los saldos, las ventas y las facturas de compra.
// Lógica pura; la lectura está en `cargar.ts`.

export type SaldoDeCuenta = { cuentaId: string; nombre: string; inicialCentimos: number; finalCentimos: number };

export type Extras = {
  fiscal: { razonSocial: string | null; ruc: string | null } | null;
  /** «RUC 20…» o «DNI 4…» por id de contacto; `null` si no se pudieron leer los contactos. */
  documentos: ReadonlyMap<string, string> | null;
  saldos: readonly SaldoDeCuenta[] | null;
  pedidos: readonly PedidoDeListaDto[] | null;
  facturas: readonly FacturaDto[] | null;
  /** Lo que no pudo entrar en el archivo, dicho en palabras. */
  avisos: readonly string[];
};

export const SIN_EXTRAS: Extras = { fiscal: null, documentos: null, saldos: null, pedidos: null, facturas: null, avisos: [] };

export const documentoDe = (c: Pick<ClienteDto, 'documentoTipo' | 'documentoNumero'>): string =>
  c.documentoTipo && c.documentoNumero ? `${ETIQUETA_DE_DOCUMENTO[c.documentoTipo]} ${c.documentoNumero}` : '';

const dentro = (fecha: string, r: { desde: string; hasta: string }) => fecha >= r.desde && fecha <= r.hasta;

/** Las ventas del mes: pedidos ya confirmados (ni borradores ni cancelados) con fecha dentro del mes. */
export const ventasDelMes = (pedidos: readonly PedidoDeListaDto[], rango: { desde: string; hasta: string }): PedidoDeListaDto[] =>
  pedidos.filter((p) => p.estado !== 'borrador' && p.estado !== 'cancelado' && dentro(p.fecha, rango)).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.codigo.localeCompare(b.codigo));

export const facturasDelMes = (facturas: readonly FacturaDto[], rango: { desde: string; hasta: string }): FacturaDto[] =>
  facturas.filter((f) => !f.anuladoEn && dentro(f.fecha, rango)).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.comprobante.localeCompare(b.comprobante));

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
