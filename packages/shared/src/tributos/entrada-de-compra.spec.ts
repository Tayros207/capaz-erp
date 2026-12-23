import { describe, expect, it } from 'vitest';
import { costoUnitarioDe, repartirTotal, totalEnSoles } from './entrada-de-compra.js';

describe('costoUnitarioDe', () => {
  it('reparte el total de la boleta entre la cantidad, con IGV incluido', () => {
    // S/ 118.00 por 10 unidades = S/ 11.800 cada una.
    expect(costoUnitarioDe(11_800, 10_000)).toBe(11_800);
    // S/ 100.00 entre 3 = S/ 33.333.
    expect(costoUnitarioDe(10_000, 3_000)).toBe(33_333);
    // S/ 45.50 por 2.5 metros = S/ 18.200.
    expect(costoUnitarioDe(4_550, 2_500)).toBe(18_200);
  });

  it('sin importe o sin cantidad no inventa un costo', () => {
    expect(costoUnitarioDe(null, 1_000)).toBeNull();
    expect(costoUnitarioDe(100, null)).toBeNull();
    expect(costoUnitarioDe(100, 0)).toBeNull();
  });
});

describe('repartirTotal', () => {
  it('una sola línea se lleva todo; la única vacía, el resto', () => {
    expect(repartirTotal(11_800, [null])).toEqual([11_800]);
    expect(repartirTotal(11_800, [8_000, null])).toEqual([8_000, 3_800]);
  });

  it('con varias vacías, sin total o sin resto no reparte', () => {
    expect(repartirTotal(11_800, [null, null])).toEqual([null, null]);
    expect(repartirTotal(null, [null])).toEqual([null]);
    expect(repartirTotal(11_800, [12_000, null])).toEqual([12_000, null]);
    expect(repartirTotal(11_800, [5_000, 5_000])).toEqual([5_000, 5_000]);
  });
});

describe('totalEnSoles', () => {
  it('convierte con el tipo de cambio anotado; sin él no hay total en soles', () => {
    expect(totalEnSoles({ moneda: 'PEN', totalCentimos: 5_900, tipoCambioMilesimas: null })).toBe(5_900);
    expect(totalEnSoles({ moneda: 'USD', totalCentimos: 10_000, tipoCambioMilesimas: 3_715 })).toBe(37_150);
    expect(totalEnSoles({ moneda: 'USD', totalCentimos: 10_000, tipoCambioMilesimas: null })).toBeNull();
  });
});
