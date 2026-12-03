import { z } from 'zod';

// Dinero en céntimos enteros (regla 9): nunca `number` con decimales. Solo soles en la V1.

export const centimosSchema = z.number().int().safe().brand<'Centimos'>();
export type Centimos = z.infer<typeof centimosSchema>;

/** `'1234.50'` → 123450. Acepta hasta dos decimales, signo y espacios; rechaza todo lo demás. */
export function aCentimos(texto: string): Centimos {
  const limpio = texto.trim().replace(/\s+/g, '');
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(limpio);
  if (!m) throw new RangeError(`Monto inválido: «${texto}».`);
  const [, signo, enteros, decimales = ''] = m;
  const valor = Number(enteros) * 100 + Number(decimales.padEnd(2, '0'));
  return centimosSchema.parse(signo ? -valor : valor);
}

/** 123450 → `S/ 1,234.50`. Formato fijo (locale es-PE) sin depender del ICU del entorno. */
export function formatearSoles(valor: Centimos | number): string {
  const c = centimosSchema.parse(valor);
  const abs = Math.abs(c);
  const enteros = Math.trunc(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const decimales = (abs % 100).toString().padStart(2, '0');
  return `${c < 0 ? '-' : ''}S/ ${enteros}.${decimales}`;
}

export const milesimasSchema = z.number().int().safe().brand<'Milesimas'>();
export type Milesimas = z.infer<typeof milesimasSchema>;

/**
 * cantidad (milésimas) × precio unitario (milésimas) → céntimos, al céntimo más cercano
 * (mitad hacia arriba). Calcula con BigInt: no pierde precisión con montos grandes.
 * 1 unidad = 1000 milésimas; 1 sol = 100 céntimos = 1000 milésimas de sol.
 * Por eso: céntimos = cantidad × precio / 1000 / 1000 × 100 = cantidad × precio / 10 000.
 */
export function importe(cantidadMilesimas: number, precioUnitarioMilesimas: number): Centimos {
  const cantidad = BigInt(milesimasSchema.parse(cantidadMilesimas));
  const precio = BigInt(milesimasSchema.parse(precioUnitarioMilesimas));
  const producto = cantidad * precio;
  const divisor = 10_000n;
  // Mitad hacia arriba (hacia +infinito): floor((2p + d) / 2d).
  const doble = 2n * producto + divisor;
  const cociente = doble / (2n * divisor);
  const resto = doble % (2n * divisor);
  const piso = resto < 0n ? cociente - 1n : cociente;
  return centimosSchema.parse(Number(piso));
}

/** Precio unitario (milésimas) que sale de repartir un importe (céntimos) entre una cantidad (milésimas), mitad hacia arriba. */
export function unitarioDeImporte(importeCentimos: number, cantidadMilesimas: number): number {
  if (!Number.isSafeInteger(importeCentimos) || importeCentimos < 0 || !Number.isSafeInteger(cantidadMilesimas) || cantidadMilesimas <= 0) throw new RangeError('Importe o cantidad inválidos.');
  const cantidad = BigInt(cantidadMilesimas);
  return Number((2n * BigInt(importeCentimos) * 10_000n + cantidad) / (2n * cantidad));
}

/**
 * Si un importe escrito puede ser el de una línea con esa cantidad y ese unitario: es cantidad × unitario, o el unitario es
 * el que sale de repartir ese importe entre la cantidad (tres decimales no siempre vuelven a dar el importe al céntimo).
 */
export function importeCorresponde(cantidadMilesimas: number, precioUnitarioMilesimas: number, importeCentimos: number): boolean {
  if (!Number.isSafeInteger(importeCentimos) || importeCentimos < 0 || !Number.isSafeInteger(cantidadMilesimas) || cantidadMilesimas <= 0) return false;
  return unitarioDeImporte(importeCentimos, cantidadMilesimas) === precioUnitarioMilesimas || importe(cantidadMilesimas, precioUnitarioMilesimas) === importeCentimos;
}

/** El importe de una línea: el escrito si corresponde a su cantidad y unitario; si no hay o no corresponde, cantidad × unitario. */
export function importeVigente(cantidadMilesimas: number, precioUnitarioMilesimas: number, importeEscritoCentimos?: number | null): Centimos {
  if (importeEscritoCentimos !== undefined && importeEscritoCentimos !== null && importeCorresponde(cantidadMilesimas, precioUnitarioMilesimas, importeEscritoCentimos)) {
    return centimosSchema.parse(importeEscritoCentimos);
  }
  return importe(cantidadMilesimas, precioUnitarioMilesimas);
}

/** Suma el IGV a un monto que no lo trae: `round(monto × (100 + igv) / 100)`, mitad hacia arriba. Sirve para céntimos y milésimas. */
export function ponerIgv(montoSinIgv: number, igvPorcentaje: number): number {
  if (!Number.isSafeInteger(montoSinIgv) || montoSinIgv < 0) throw new RangeError('El monto no es un entero seguro no negativo.');
  if (!Number.isInteger(igvPorcentaje) || igvPorcentaje < 0 || igvPorcentaje > 100) throw new RangeError('El IGV debe ser un entero de 0 a 100.');
  return Number((BigInt(montoSinIgv) * BigInt(100 + igvPorcentaje) + 50n) / 100n);
}
