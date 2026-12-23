import type { ComprobanteDto } from '../contratos/registro-comprobantes.js';

// Cuánto costó cada cosa que entró con una compra. El costo se toma del TOTAL del comprobante, con su IGV: así se cuestea hoy
// todo el inventario (si las facturas deben ir sin IGV lo decide el contador). Cantidades y costos en milésimas; importes en céntimos.

/** El total en soles; `null` si está en otra moneda y no se anotó el tipo de cambio. */
export function totalEnSoles(c: Pick<ComprobanteDto, 'moneda' | 'totalCentimos' | 'tipoCambioMilesimas'>): number | null {
  if (c.moneda === 'PEN') return c.totalCentimos;
  return c.tipoCambioMilesimas === null ? null : Math.round((c.totalCentimos * c.tipoCambioMilesimas) / 1000);
}

/**
 * Lo que costó cada línea. La única línea sin importe se lleva lo que queda del total; si hay varias sin importe no se
 * reparte (sería inventar un costo) y quedan en `null`. Tampoco se deja un resto negativo.
 */
export function repartirTotal(totalCentimos: number | null, importes: ReadonlyArray<number | null>): Array<number | null> {
  const vacias = importes.filter((i) => i === null).length;
  if (totalCentimos === null || vacias !== 1) return [...importes];
  const resto = totalCentimos - importes.reduce<number>((s, i) => s + (i ?? 0), 0);
  return importes.map((i) => i ?? (resto > 0 ? resto : null));
}

/** El costo de una unidad, en milésimas de sol: importe entre cantidad, redondeado. `null` sin importe o sin cantidad. */
export function costoUnitarioDe(importeCentimos: number | null, cantidadMilesimas: number | null): number | null {
  if (importeCentimos === null || cantidadMilesimas === null || cantidadMilesimas <= 0) return null;
  const cantidad = BigInt(cantidadMilesimas);
  return Number((BigInt(importeCentimos) * 10_000n + cantidad / 2n) / cantidad);
}
