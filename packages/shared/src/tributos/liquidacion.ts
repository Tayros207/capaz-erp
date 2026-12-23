import type { Regimen } from '../contratos/fiscal.js';
import type { FilaDeRegistro } from './registros.js';
import { tasaDelRegimen } from './estimacion.js';
import { daCreditoFiscal } from './sustento.js';

// Lo que sale de los dos registros: IGV por pagar y pago a cuenta de renta. Es una estimación para revisar con el contador.

/** Una tasa propia mayor a 30 % es un error de digitación: se ignora y se usa la del régimen. */
export const TASA_DE_RENTA_MAXIMA = 30_000;

export type Liquidacion = {
  regimen: Regimen;
  ventasBaseCentimos: number;
  ventasNoGravadoCentimos: number;
  igvDeVentasCentimos: number;
  comprasBaseCentimos: number;
  /** IGV de compras que sí da crédito fiscal. */
  igvDeComprasCentimos: number;
  /** IGV de compras con boleta, ticket u otro comprobante sin crédito: no se resta. */
  igvSinCreditoCentimos: number;
  saldoAFavorAnteriorCentimos: number;
  igvPorPagarCentimos: number;
  /** Lo que queda a favor para el mes siguiente si el crédito supera al débito. */
  saldoAFavorSiguienteCentimos: number;
  ingresosNetosCentimos: number;
  /** Milésimas de punto porcentual (1 % = 1000); `null` si el régimen no la calcula. */
  tasaDeRentaMilesimas: number | null;
  pagoACuentaCentimos: number;
  totalAPagarCentimos: number;
  /** Filas que no suman por estar en otra moneda sin tipo de cambio. */
  filasSinSumar: number;
};

const sumar = (filas: readonly FilaDeRegistro[], campo: 'baseCentimos' | 'igvCentimos' | 'noGravadoCentimos') =>
  filas.filter((f) => f.suma).reduce((s, f) => s + f[campo], 0);

/**
 * `tasaPropia`: la que dice el contador (coeficiente, 0.8 %…), en milésimas de punto porcentual; sin ella, la del régimen.
 * `acumulado`: lo vendido en el año hasta este mes, incluido. Sin él no se sabe si se pasaron las 300 UIT y rige la tasa de partida.
 */
export function liquidar(
  ventas: readonly FilaDeRegistro[], compras: readonly FilaDeRegistro[], regimen: Regimen, saldoAFavorAnteriorCentimos = 0, tasaPropia: number | null = null,
  acumulado: { ingresosCentimos: number; anio: number } | null = null,
): Liquidacion {
  const conCredito = compras.filter((f) => daCreditoFiscal(f.tipo));
  const sinCredito = compras.filter((f) => !daCreditoFiscal(f.tipo));
  const igvDeVentas = sumar(ventas, 'igvCentimos');
  const igvDeCompras = sumar(conCredito, 'igvCentimos');
  const neto = igvDeVentas - igvDeCompras - saldoAFavorAnteriorCentimos;
  const ingresosNetos = sumar(ventas, 'baseCentimos') + sumar(ventas, 'noGravadoCentimos');
  const tasa = regimen === 'nrus' ? null : (tasaPropia !== null && tasaPropia <= TASA_DE_RENTA_MAXIMA ? tasaPropia : tasaDelRegimen(regimen, acumulado));
  const pagoACuenta = tasa === null ? 0 : Math.max(0, Math.round((ingresosNetos * tasa) / 100_000));
  const igvPorPagar = regimen === 'nrus' ? 0 : Math.max(0, neto);
  return {
    regimen,
    ventasBaseCentimos: sumar(ventas, 'baseCentimos'),
    ventasNoGravadoCentimos: sumar(ventas, 'noGravadoCentimos'),
    igvDeVentasCentimos: igvDeVentas,
    comprasBaseCentimos: sumar(compras, 'baseCentimos'),
    igvDeComprasCentimos: igvDeCompras,
    igvSinCreditoCentimos: sumar(sinCredito, 'igvCentimos'),
    saldoAFavorAnteriorCentimos,
    igvPorPagarCentimos: igvPorPagar,
    saldoAFavorSiguienteCentimos: regimen === 'nrus' ? 0 : Math.max(0, -neto),
    ingresosNetosCentimos: ingresosNetos,
    tasaDeRentaMilesimas: tasa,
    pagoACuentaCentimos: pagoACuenta,
    totalAPagarCentimos: igvPorPagar + pagoACuenta,
    filasSinSumar: [...ventas, ...compras].filter((f) => !f.suma).length,
  };
}
