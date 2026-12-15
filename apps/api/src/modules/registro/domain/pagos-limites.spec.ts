import { describe, expect, it } from 'vitest';
import { LIMITES_INICIALES_DE_PAGO } from '@capaz/shared';
import { cabeEnElTopePorDia, cabeEnElTopePorPago, formatearMonto, limitesIniciales, necesitaSegundaAprobacion, validarLimites } from './pagos-limites.js';

const L = limitesIniciales();

describe('límites iniciales (D7)', () => {
  it('S/ 1 000 por pago, S/ 3 000 por día y segunda aprobación desde S/ 500', () => {
    expect(L).toEqual({ maxPorPagoCentimos: 100_000, maxPorDiaCentimos: 300_000, segundaAprobacionDesdeCentimos: 50_000 });
    expect(L).toEqual(LIMITES_INICIALES_DE_PAGO);
    expect(validarLimites(L)).toEqual({ ok: true });
  });

  it('cada llamada da una copia: nadie cambia los valores iniciales', () => {
    const a = limitesIniciales();
    a.maxPorPagoCentimos = 1;
    expect(limitesIniciales().maxPorPagoCentimos).toBe(100_000);
  });

  it('formatea soles y dólares', () => {
    expect(formatearMonto('PEN', 123_450)).toBe('S/ 1,234.50');
    expect(formatearMonto('USD', 123_450)).toBe('US$ 1,234.50');
  });
});

describe('validarLimites', () => {
  it('rechaza ceros, decimales y un día menor que el pago', () => {
    expect(validarLimites({ ...L, maxPorPagoCentimos: 0 }).ok).toBe(false);
    expect(validarLimites({ ...L, maxPorDiaCentimos: 99.5 }).ok).toBe(false);
    expect(validarLimites({ ...L, segundaAprobacionDesdeCentimos: -1 }).ok).toBe(false);
    const r = validarLimites({ ...L, maxPorDiaCentimos: 99_999 });
    expect(r).toMatchObject({ ok: false, codigo: 'argumentos_invalidos' });
  });
});

describe('segunda aprobación', () => {
  it('desde el umbral inclusive', () => {
    expect(necesitaSegundaAprobacion(49_999, L)).toBe(false);
    expect(necesitaSegundaAprobacion(50_000, L)).toBe(true);
    expect(necesitaSegundaAprobacion(100_000, L)).toBe(true);
  });
});

describe('tope por pago y por día', () => {
  it('el pago igual al máximo pasa; un céntimo más no', () => {
    expect(cabeEnElTopePorPago(100_000, 'PEN', L)).toEqual({ ok: true });
    const r = cabeEnElTopePorPago(100_001, 'PEN', L);
    expect(r).toMatchObject({ ok: false, codigo: 'conflicto' });
    expect(r.ok ? '' : r.mensaje).toContain('S/ 1,000.01');
  });

  it('el día suma lo ya comprometido', () => {
    expect(cabeEnElTopePorDia(100_000, 200_000, 'PEN', L)).toEqual({ ok: true });
    const r = cabeEnElTopePorDia(100_001, 200_000, 'PEN', L);
    expect(r.ok).toBe(false);
    expect(r.ok ? '' : r.mensaje).toContain('queda libre S/ 1,000.00');
    expect(cabeEnElTopePorDia(1, 300_000, 'USD', L).ok).toBe(false);
  });

  it('con el día ya pasado del máximo, lo libre es cero', () => {
    const r = cabeEnElTopePorDia(1, 400_000, 'PEN', L);
    expect(r.ok ? '' : r.mensaje).toContain('queda libre S/ 0.00');
  });

  it('rechaza importes que no son enteros', () => {
    expect(() => cabeEnElTopePorPago(10.5, 'PEN', L)).toThrow(RangeError);
  });
});
