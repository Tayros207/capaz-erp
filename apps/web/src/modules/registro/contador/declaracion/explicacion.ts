import { formatearSoles, type TipoDeComprobante } from '@capaz/shared';
import type { Liquidacion } from './liquidacion.ts';

// Los textos que explican el cálculo y los conceptos, en palabras de todos los días. Lógica pura: no sabe de pantallas.

export type PasoDeCalculo = {
  /** `=` marca el resultado de cada cuenta; `·` es un dato que no entra en la cuenta. */
  signo: '+' | '−' | '×' | '=' | '·';
  texto: string;
  valor: string;
  nota: string;
};

export type CuentaDelMes = { titulo: string; pasos: PasoDeCalculo[] };

/** Lo que hace falta para explicar la cuenta: la liquidación de la pantalla o la que devuelve `tributos_estimar`. */
export type CifrasDeLaCuenta =
  & Pick<Liquidacion, 'regimen' | 'igvDeVentasCentimos' | 'igvDeComprasCentimos' | 'saldoAFavorAnteriorCentimos' | 'saldoAFavorSiguienteCentimos' | 'igvPorPagarCentimos' | 'ingresosNetosCentimos' | 'tasaDeRentaMilesimas' | 'pagoACuentaCentimos' | 'totalAPagarCentimos'>
  & { igvSinCreditoCentimos?: number };

const porcentaje = (milesimas: number) => `${(milesimas / 1000).toLocaleString('es-PE', { maximumFractionDigits: 2 })} %`;

function cuentaDelIgv(l: CifrasDeLaCuenta): CuentaDelMes {
  const pasos: PasoDeCalculo[] = [
    { signo: '+', texto: 'IGV de tus ventas', valor: formatearSoles(l.igvDeVentasCentimos), nota: 'El IGV que cobraste a tus clientes en las facturas y boletas del mes. Las notas de crédito lo restan.' },
    { signo: '−', texto: 'IGV de tus compras con factura (crédito fiscal)', valor: formatearSoles(l.igvDeComprasCentimos), nota: 'El IGV que ya pagaste a tus proveedores y se descuenta. Solo cuentan facturas, notas y recibos de servicios públicos.' },
  ];
  if (l.saldoAFavorAnteriorCentimos > 0) pasos.push({ signo: '−', texto: 'Saldo a favor del mes anterior', valor: formatearSoles(l.saldoAFavorAnteriorCentimos), nota: 'Lo que te quedó a favor en tu declaración anterior.' });
  const sinCredito = l.igvSinCreditoCentimos ?? 0;
  if (sinCredito > 0) pasos.push({ signo: '·', texto: 'IGV de compras con boleta o ticket', valor: formatearSoles(sinCredito), nota: 'No se descuenta: la boleta y el ticket no dan crédito fiscal. Para descontar el IGV, pide factura con tu RUC.' });
  const aFavor = l.saldoAFavorSiguienteCentimos > 0;
  pasos.push(aFavor
    ? { signo: '=', texto: 'No pagas IGV: queda a favor', valor: formatearSoles(l.saldoAFavorSiguienteCentimos), nota: 'Descontaste más IGV del que cobraste. Ese saldo lo puedes usar el mes siguiente.' }
    : { signo: '=', texto: 'IGV por pagar', valor: formatearSoles(l.igvPorPagarCentimos), nota: 'Lo que cobraste de IGV menos lo que puedes descontar.' });
  return { titulo: 'Cómo sale el IGV', pasos };
}

function cuentaDeRenta(l: CifrasDeLaCuenta): CuentaDelMes {
  const tasa = l.tasaDeRentaMilesimas as number;
  return {
    titulo: 'Cómo sale el pago a cuenta de renta',
    pasos: [
      { signo: '+', texto: 'Tus ventas del mes sin IGV', valor: formatearSoles(l.ingresosNetosCentimos), nota: 'La base de tus ventas más lo exonerado o inafecto, con las notas de crédito restando.' },
      { signo: '×', texto: 'Porcentaje del pago a cuenta', valor: porcentaje(tasa), nota: 'Es el porcentaje de referencia de tu régimen. Tu contador puede darte otro: se cambia en Ajustes › Comprobantes.' },
      { signo: '=', texto: 'Pago a cuenta de renta', valor: formatearSoles(l.pagoACuentaCentimos), nota: 'Es un adelanto del impuesto a la renta del año, no el impuesto final.' },
    ],
  };
}

/** Las cuentas del mes, de las que sale lo que «tocaría pagar». El Nuevo RUS no tiene ninguna: paga una cuota fija. */
export function cuentasDelMes(l: CifrasDeLaCuenta): CuentaDelMes[] {
  if (l.regimen === 'nrus' || l.tasaDeRentaMilesimas === null) return [];
  return [
    cuentaDelIgv(l),
    cuentaDeRenta(l),
    { titulo: 'Total estimado', pasos: [{ signo: '=', texto: 'IGV por pagar + pago a cuenta de renta', valor: formatearSoles(l.totalAPagarCentimos), nota: 'Es una estimación para hablarla con tu contador: la cifra final es la del formulario de SUNAT.' }] },
  ];
}

/** Qué es cada tipo de comprobante y si da crédito fiscal, para quien no los distingue. */
export function ayudaDelTipo(tipo: TipoDeComprobante, sentido: 'venta' | 'compra'): string {
  const compra = sentido === 'compra';
  switch (tipo) {
    case '01': return compra ? 'Factura: trae el RUC de tu empresa y su IGV se descuenta de lo que pagas (crédito fiscal).' : 'Factura: la pide una empresa y lleva su RUC. Su IGV es el que cobraste.';
    case '03': return compra ? 'Boleta: su IGV no se descuenta. Sirve como gasto, con tope, solo si el proveedor es del Nuevo RUS y lleva tu RUC; si no, pide factura.' : 'Boleta: para consumidores finales. Si pasa de S/ 700 lleva el documento del cliente.';
    case '07': return 'Nota de crédito: corrige o devuelve parte de una factura o boleta ya emitida. Resta de las sumas.';
    case '08': return 'Nota de débito: cobra un monto adicional a una factura o boleta ya emitida. Suma.';
    case '12': return compra ? 'Ticket de caja: su IGV no se descuenta.' : 'Ticket de máquina registradora: sin cliente identificado.';
    case '14': return 'Recibo de luz, agua o teléfono: si sale a nombre de tu empresa con RUC, su IGV se descuenta.';
    default: return 'Un comprobante sin código de SUNAT (por ejemplo un recibo simple): no da crédito fiscal.';
  }
}

export const GLOSARIO: ReadonlyArray<{ termino: string; significa: string }> = [
  { termino: 'IGV', significa: 'El impuesto que va incluido en el precio de lo que vendes y compras (18 % en 2026). Tú lo cobras a tus clientes y lo entregas a SUNAT, menos el que ya pagaste.' },
  { termino: 'Crédito fiscal', significa: 'El IGV de tus compras con factura. Se resta del IGV de tus ventas, así pagas solo la diferencia.' },
  { termino: 'Base', significa: 'El precio sin IGV. El total del comprobante es la base más el IGV.' },
  { termino: 'Exonerado o inafecto', significa: 'Ventas que no llevan IGV: la ley las libera (exonerado) o no entran en el impuesto (inafecto). Se anotan aparte de la base.' },
  { termino: 'Pago a cuenta de renta', significa: 'Un adelanto mensual del impuesto a la renta, calculado como un porcentaje de lo que vendiste en el mes.' },
  { termino: 'Nota de crédito', significa: 'Un comprobante que corrige otro ya emitido (devolución, descuento, error). Resta en el registro.' },
  { termino: 'Saldo a favor', significa: 'Cuando descontaste más IGV del que cobraste: no pagas ese mes y la diferencia pasa al siguiente.' },
  { termino: 'Prorrata', significa: 'Si vendes con IGV y sin IGV a la vez, solo una parte del IGV de tus compras se descuenta. Tu contador la calcula; Capaz no.' },
  { termino: 'Pedido y comprobante', significa: 'El pedido es lo que acordaste con tu cliente. El comprobante es la factura o boleta que emitiste. El registro de ventas se arma con los comprobantes.' },
];
