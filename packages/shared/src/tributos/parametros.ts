import type { Regimen } from '../contratos/fiscal.js';

// Los números de la ley que cambian con los años, en un solo archivo, con su fuente y el día en que se leyeron. Son para
// ESTIMAR y avisar: la cifra oficial es la del formulario de SUNAT. Cada diciembre se agrega el año nuevo.

/** Valor de la UIT de cada año, en céntimos. Fuente: https://www.sunat.gob.pe/indicestasas/uit.html (leído el 2026-12-23; la de 2027 no estaba publicada). */
const UIT_EN_CENTIMOS: Readonly<Record<number, number>> = { 2026: 550_000 };

export type Uit = {
  centimos: number;
  /** El año del que es el valor: si no es el pedido, todavía no se cargó el suyo y se usa el último conocido. */
  anio: number;
  delAnio: boolean;
};

/** La UIT de un año; si no está cargada, la del año conocido más cercano (el anterior o, si no hay, el primero) y se dice. */
export function uitDe(anio: number): Uit {
  const conocidos = Object.keys(UIT_EN_CENTIMOS).map(Number).sort((a, b) => a - b);
  const usado = conocidos.filter((a) => a <= anio).at(-1) ?? (conocidos[0] as number);
  return { centimos: UIT_EN_CENTIMOS[usado] as number, anio: usado, delAnio: usado === anio };
}

/**
 * Tasa reducida (IGV + municipal) de las MYPE de restaurantes, hoteles y alojamientos turísticos, en milésimas (10.5 % = 105).
 * Fuentes, leídas el 2026-12-23: Ley 32219 (8 % en 2025 y 2026, 12 % en 2027; https://busquedas.elperuano.pe/api/visor_html/2357993-3)
 * y la tabla de SUNAT con el municipal (10.50 % en 2026 y 15 % en 2027;
 * https://orientacion.sunat.gob.pe/reduccion-del-igv-para-restaurantes-hoteles-y-alojamiento-turisticos-1). Termina el 2027-12-31.
 */
const TASA_REDUCIDA: ReadonlyArray<{ desde: string; hasta: string; milesimas: number }> = [
  { desde: '2022-09-01', hasta: '2025-12-31', milesimas: 100 },
  { desde: '2026-01-01', hasta: '2026-12-31', milesimas: 105 },
  { desde: '2027-01-01', hasta: '2027-12-31', milesimas: 150 },
];

/** La tasa reducida que rige en la fecha del comprobante (`AAAA-MM-DD`), en milésimas; `null` si ese día no hay ninguna. */
export const tasaIgvReducida = (fecha: string): number | null => TASA_REDUCIDA.find((t) => fecha >= t.desde && fecha <= t.hasta)?.milesimas ?? null;

/** «10.5 %», de milésimas (105). */
export const textoDeTasaIgv = (milesimas: number): string => `${milesimas / 10} %`;

/** La boleta de venta identifica al cliente cuando SUPERA este total (S/ 700 exactos todavía no). */
export const BOLETA_CON_DOCUMENTO_CENTIMOS = 70_000;
/** La detracción alcanza a operaciones de MÁS de S/ 700 (el transporte de carga tiene otro monto). */
export const DETRACCION_DESDE_CENTIMOS = 70_000;
/** Desde estos montos el pago va por banco, tarjeta o similar (DL 1529): en efectivo se pierde el gasto y el crédito fiscal. */
export const BANCARIZACION_CENTIMOS: Readonly<Record<string, number>> = { PEN: 200_000, USD: 50_000 };

/** ¿Un pago en efectivo de ese monto debió ir por banco? En una moneda sin monto en la norma no se afirma. */
export const debeIrPorBanco = (montoCentimos: number, moneda: string = 'PEN'): boolean => montoCentimos >= (BANCARIZACION_CENTIMOS[moneda] ?? Number.POSITIVE_INFINITY);

/** El MYPE Tributario paga 1 % hasta 300 UIT de ingresos del año; desde el mes en que las pasa, el mayor entre su coeficiente y 1.5 %. */
export const UIT_DEL_CAMBIO_DE_TASA_RMT = 300;
export const TASA_RMT_SOBRE_300_UIT_MILESIMAS = 1500;
/** Las boletas del Nuevo RUS sustentan gasto hasta 6 % de lo anotado con comprobantes que sí lo dan, y nunca más de 200 UIT (art. 37 de la Ley de Renta). */
export const PORCENTAJE_DE_BOLETAS = 6;
export const UIT_TOPE_DE_BOLETAS = 200;

/** Tope de ingresos del año de cada régimen, en céntimos; `null` = sin tope. Fuente: https://www.gob.pe/280-regimenes-tributarios (según el plan del 2026-12-23). */
export function topeDeIngresos(regimen: Regimen, anio: number): number | null {
  switch (regimen) {
    case 'nrus': return 9_600_000;
    case 'rer': return 52_500_000;
    case 'rmt': return 1_700 * uitDe(anio).centimos;
    default: return null;
  }
}
/** El Nuevo RUS y el RER también limitan las compras del año; los demás no. */
export const topeDeCompras = (regimen: Regimen): number | null => (regimen === 'nrus' ? 9_600_000 : regimen === 'rer' ? 52_500_000 : null);
