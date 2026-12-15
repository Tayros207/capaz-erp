import { describe, expect, it } from 'vitest';
import { PASO_DE_POSICION, posicionEntre, posicionesNumeradas } from './posicion.js';

describe('posicionEntre', () => {
  it('en un día vacío toma la primera posición', () => {
    expect(posicionEntre(null, null)).toBe(PASO_DE_POSICION);
  });

  it('al final va un paso después de la última y al principio un paso antes de la primera', () => {
    expect(posicionEntre(3072, null)).toBe(3072 + PASO_DE_POSICION);
    expect(posicionEntre(null, 1024)).toBe(1024 - PASO_DE_POSICION);
    expect(posicionEntre(null, -5)).toBeLessThan(-5);
  });

  it('entre dos vecinas toma el punto medio, sin tocar a las demás', () => {
    expect(posicionEntre(1024, 2048)).toBe(1536);
    expect(posicionEntre(1024, 1536)).toBe(1280);
  });

  it('se puede partir muchas veces seguidas y siempre queda entre las dos', () => {
    let previa = 1024;
    const siguiente = 2048;
    for (let i = 0; i < 40; i++) {
      const p = posicionEntre(previa, siguiente)!;
      expect(p).toBeGreaterThan(previa);
      expect(p).toBeLessThan(siguiente);
      previa = p;
    }
  });

  it('devuelve null cuando ya no cabe un número entre las vecinas', () => {
    const a = 1;
    const b = a + Number.EPSILON; // el número que sigue a 1: no hay otro en medio
    expect(posicionEntre(a, b)).toBeNull();
  });

  it('devuelve null si las vecinas están desordenadas o son iguales', () => {
    expect(posicionEntre(2048, 1024)).toBeNull();
    expect(posicionEntre(1024, 1024)).toBeNull();
  });

  it('funciona con posiciones negativas y con decimales', () => {
    expect(posicionEntre(-2048, 0)).toBe(-1024);
    expect(posicionEntre(0.5, 0.75)).toBe(0.625);
  });
});

describe('posicionesNumeradas', () => {
  it('numera de a un paso desde el primero', () => {
    expect(posicionesNumeradas(3)).toEqual([1024, 2048, 3072]);
    expect(posicionesNumeradas(0)).toEqual([]);
  });
});
