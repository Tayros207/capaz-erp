import { describe, expect, it } from 'vitest';
import { porUnidadDiezmilesimas, resolverContenido } from './precio-proveedor.js';

describe('precio por unidad', () => {
  it('reparte el precio de la presentación entre lo que trae', () => {
    expect(porUnidadDiezmilesimas(90_000, 500_000)).toBe(1800); // S/ 90 la resma de 500 → 0.1800 el pliego
    expect(porUnidadDiezmilesimas(35_000, 1_000_000)).toBe(350); // S/ 35 el millar → 0.0350
    expect(porUnidadDiezmilesimas(450, 1000)).toBe(4500);
  });

  it('redondea a la diezmilésima más cercana', () => {
    expect(porUnidadDiezmilesimas(1000, 3000)).toBe(3333);
    expect(porUnidadDiezmilesimas(2000, 3000)).toBe(6667);
  });

  it('no pierde precisión con montos grandes', () => {
    expect(porUnidadDiezmilesimas(900_000_000_000, 1000)).toBe(9_000_000_000_000);
  });
});

describe('contenido de la presentación', () => {
  const unidades = [{ unidad: 'resma', factorMilesimas: 500_000 }];

  it('sin presentación es la unidad del producto y trae 1', () => {
    expect(resolverContenido({ unidadBase: 'Pliego', unidades })).toEqual({ ok: true, presentacion: 'pliego', contenidoMilesimas: 1000 });
  });

  it('toma la equivalencia de la ficha del producto, y lo escrito manda sobre ella', () => {
    expect(resolverContenido({ unidadBase: 'pliego', presentacion: ' Resma ', unidades })).toEqual({ ok: true, presentacion: 'resma', contenidoMilesimas: 500_000 });
    expect(resolverContenido({ unidadBase: 'pliego', presentacion: 'resma', contenidoMilesimas: 250_000, unidades })).toMatchObject({ contenidoMilesimas: 250_000 });
  });

  it('no adivina lo que trae una presentación desconocida', () => {
    expect(resolverContenido({ unidadBase: 'pliego', presentacion: 'paquete', unidades })).toEqual({ ok: false, motivo: 'Indica cuántos «pliego» trae un(a) «paquete».' });
  });

  it('la unidad del producto no puede traer otra cantidad', () => {
    expect(resolverContenido({ unidadBase: 'pliego', presentacion: 'pliego', contenidoMilesimas: 500_000, unidades }).ok).toBe(false);
  });
});
