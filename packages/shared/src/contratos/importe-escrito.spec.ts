import { describe, expect, it } from 'vitest';
import { importeCorresponde, importeVigente } from '../dinero.js';
import { calcularTotalesDePedido, lineaDeEntradaSchema } from './ordenes.js';

const linea = (cantidadMilesimas: number, precioUnitarioMilesimas: number, importeCentimos?: number) => ({ cantidadMilesimas, precioUnitarioMilesimas, afectoIgv: false, importeCentimos });

describe('el importe escrito de una línea', () => {
  it.each([
    ['850 unidades a S/ 70.00', 850_000, 82, 7_000],
    ['3000 unidades a S/ 100.00', 3_000_000, 33, 10_000],
    ['15 millares a S/ 1000.00', 15_000, 66_667, 100_000],
  ])('%s se cobra tal cual', (_, cantidad, unitario, centimos) => {
    expect(calcularTotalesDePedido([linea(cantidad, unitario, centimos)], 0).totalCentimos).toBe(centimos);
  });
  it('sin importe escrito sigue siendo cantidad × unitario', () => {
    expect(calcularTotalesDePedido([linea(850_000, 82)], 0).totalCentimos).toBe(6_970);
  });
  it('con IGV, base e IGV suman el importe escrito', () => {
    const t = calcularTotalesDePedido([{ ...linea(850_000, 82, 7_000), afectoIgv: true }], 18);
    expect(t).toMatchObject({ totalCentimos: 7_000, subtotalCentimos: 5_932, igvCentimos: 1_068 });
  });
  it('un importe que no sale de ese unitario no corresponde', () => {
    expect(importeCorresponde(850_000, 82, 100)).toBe(false);
    expect(importeVigente(850_000, 82, 100)).toBe(6_970);
    const base = { descripcion: 'Volantes', cantidadMilesimas: 850_000, precioUnitarioMilesimas: 82 };
    expect(lineaDeEntradaSchema.safeParse({ ...base, importeCentimos: 7_000 }).success).toBe(true);
    expect(lineaDeEntradaSchema.safeParse({ ...base, importeCentimos: 100 }).success).toBe(false);
  });
});
