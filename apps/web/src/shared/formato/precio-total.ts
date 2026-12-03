import { importe, importeCorresponde } from '@capaz/shared';
import { milesimasATexto } from './milesimas.ts';

/** Lo que resulta de repartir un precio total entre una cantidad. */
export type UnitarioDeTotal = {
  /** Precio de una unidad en milésimas de sol, entero (regla 9). */
  precioUnitarioMilesimas: number;
  /** Lo que da cantidad × ese unitario, en céntimos, con la misma cuenta del servidor. */
  importeCentimos: number;
  /** `false` cuando el unitario, que solo guarda tres decimales, no reproduce el total tecleado al céntimo. */
  exacto: boolean;
};

/**
 * El precio total de un trabajo y su cantidad → el precio unitario (milésimas, mitad hacia arriba). La cuenta es
 * unitario = total × 10 000 ÷ cantidad, la inversa de `importe`. Nulo si falta un dato, la cantidad no es positiva
 * o el resultado no cabe.
 */
export function unitarioDeTotal(totalCentimos: number | null, cantidadMilesimas: number | null): UnitarioDeTotal | null {
  if (totalCentimos === null || cantidadMilesimas === null) return null;
  if (!Number.isSafeInteger(totalCentimos) || !Number.isSafeInteger(cantidadMilesimas) || totalCentimos < 0 || cantidadMilesimas <= 0) return null;
  const cantidad = BigInt(cantidadMilesimas);
  const unitario = (2n * BigInt(totalCentimos) * 10_000n + cantidad) / (2n * cantidad);
  if (unitario > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  const precioUnitarioMilesimas = Number(unitario);
  try {
    const importeCentimos = importe(cantidadMilesimas, precioUnitarioMilesimas);
    return { precioUnitarioMilesimas, importeCentimos, exacto: importeCentimos === totalCentimos };
  } catch {
    return null;
  }
}

/** Qué resulta de una fila donde se puede escribir el precio unitario o el importe: lo último escrito manda. */
export type PrecioEImporte = {
  /** Unitario en milésimas (el que se guarda); nulo si todavía no hay con qué calcularlo. */
  precioUnitarioMilesimas: number | null;
  /** Lo que da cantidad × unitario, en céntimos, con la cuenta del servidor; nulo si falta un dato. */
  importeCentimos: number | null;
  /** `false` cuando el unitario (tres decimales) no reproduce el importe escrito al céntimo. */
  exacto: boolean;
};

/**
 * Precio unitario e importe de una fila. Si manda el precio, el importe es cantidad × precio; si manda el importe,
 * el unitario sale de repartirlo entre la cantidad (`unitarioDeTotal`) y el importe mostrado es el que da ese unitario.
 */
export function resolverPrecioEImporte(
  cantidadMilesimas: number | null,
  precioUnitarioMilesimas: number | null,
  importeEscritoCentimos: number | null,
  manda: 'precio' | 'importe',
): PrecioEImporte {
  if (manda === 'importe') {
    const r = unitarioDeTotal(importeEscritoCentimos, cantidadMilesimas);
    if (r) return { precioUnitarioMilesimas: r.precioUnitarioMilesimas, importeCentimos: r.importeCentimos, exacto: r.exacto };
    return { precioUnitarioMilesimas: null, importeCentimos: importeEscritoCentimos, exacto: true };
  }
  if (precioUnitarioMilesimas === null || cantidadMilesimas === null || cantidadMilesimas <= 0) return { precioUnitarioMilesimas, importeCentimos: null, exacto: true };
  try {
    return { precioUnitarioMilesimas, importeCentimos: importe(cantidadMilesimas, precioUnitarioMilesimas), exacto: true };
  } catch {
    return { precioUnitarioMilesimas, importeCentimos: null, exacto: true };
  }
}

/**
 * El unitario para leer o imprimir. Si el importe se escribió y tres decimales no lo reproducen, muestra los decimales
 * necesarios (850 a S/ 70.00 → «0.08235») para que la multiplicación cuadre a la vista. Es solo texto: se guardan tres.
 */
export function textoDeUnitario(cantidadMilesimas: number, precioUnitarioMilesimas: number, importeCentimos: number | null): string {
  const guardado = milesimasATexto(precioUnitarioMilesimas);
  if (importeCentimos === null || !importeCorresponde(cantidadMilesimas, precioUnitarioMilesimas, importeCentimos) || importe(cantidadMilesimas, precioUnitarioMilesimas) === importeCentimos) return guardado;
  return unitarioQueReproduce(cantidadMilesimas, importeCentimos) ?? guardado;
}

/** El unitario con los menos decimales (de 4 a 12) que multiplicado por la cantidad devuelve el importe; nulo si ninguno. */
export function unitarioQueReproduce(cantidadMilesimas: number, importeCentimos: number): string | null {
  const cantidad = BigInt(cantidadMilesimas);
  for (let decimales = 4; decimales <= 12; decimales++) {
    // unitario × 10^decimales = importe × 10^(decimales+1) / cantidad (mitad hacia arriba); sirve si al multiplicar vuelve el importe.
    const escala = 10n ** BigInt(decimales + 1);
    const unitario = (2n * BigInt(importeCentimos) * escala + cantidad) / (2n * cantidad);
    if ((2n * cantidad * unitario + escala) / (2n * escala) !== BigInt(importeCentimos)) continue;
    const texto = unitario.toString().padStart(decimales + 1, '0');
    const enteros = texto.slice(0, -decimales).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return `${enteros}.${texto.slice(-decimales).replace(/(\d{2}\d*?)0+$/, '$1')}`;
  }
  return null;
}
