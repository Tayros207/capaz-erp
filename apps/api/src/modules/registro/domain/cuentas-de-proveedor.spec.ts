import { describe, expect, it } from 'vitest';
import { cuentaPuedeAsignarse, cuentaSirveParaPagar, etiquetaDeCuenta, normalizarNumeroDeCuenta, puedeDesactivarse, puedeVerificarse, type CuentaParaPagar } from './cuentas-de-proveedor.js';

const cuenta = (extra: Partial<CuentaParaPagar> = {}): CuentaParaPagar => ({ id: 'c1', proveedorId: 'p1', moneda: 'PEN', estado: 'verificada', ...extra });

describe('número de cuenta', () => {
  it('quita espacios y guiones y guarda los últimos 4', () => {
    expect(normalizarNumeroDeCuenta('bcp', 'cuenta', '194-1234567-0-12')).toEqual({ ok: true, numero: '1941234567012', ultimos4: '7012' });
  });

  it('valida el largo según el tipo', () => {
    expect(normalizarNumeroDeCuenta('bcp', 'cuenta', '1234567').ok).toBe(false);
    expect(normalizarNumeroDeCuenta('bcp', 'cuenta', '12345678').ok).toBe(true);
    expect(normalizarNumeroDeCuenta('bcp', 'cuenta', '1'.repeat(21)).ok).toBe(false);
    expect(normalizarNumeroDeCuenta('interbank', 'cci', '1'.repeat(19)).ok).toBe(false);
    expect(normalizarNumeroDeCuenta('interbank', 'cci', '0021 9300 0123 4567 8901').ok).toBe(true);
  });

  it('el celular lleva 9 cifras y empieza con 9; Yape y Plin solo con celular', () => {
    expect(normalizarNumeroDeCuenta('yape', 'celular', '987 654 321')).toEqual({ ok: true, numero: '987654321', ultimos4: '4321' });
    expect(normalizarNumeroDeCuenta('plin', 'celular', '887654321').ok).toBe(false);
    expect(normalizarNumeroDeCuenta('yape', 'cuenta', '12345678').ok).toBe(false);
    expect(normalizarNumeroDeCuenta('bcp', 'celular', '987654321').ok).toBe(false);
    expect(normalizarNumeroDeCuenta('otro', 'celular', '987654321').ok).toBe(true);
  });

  it('rechaza letras y vacío', () => {
    expect(normalizarNumeroDeCuenta('bcp', 'cuenta', '1234ABCD5678')).toMatchObject({ ok: false, codigo: 'argumentos_invalidos' });
    expect(normalizarNumeroDeCuenta('bcp', 'cuenta', '  ').ok).toBe(false);
  });

  it('la etiqueta nunca lleva el número', () => {
    expect(etiquetaDeCuenta('bcp', '4321')).toBe('BCP ···4321');
  });
});

describe('verificar una cuenta (D10)', () => {
  it('otra persona la verifica; la misma solo en el modo de un solo usuario', () => {
    const nueva = { estado: 'pendiente' as const, creadaPor: 'ana' };
    expect(puedeVerificarse(nueva, 'beto', false)).toEqual({ ok: true });
    expect(puedeVerificarse(nueva, 'ana', false)).toMatchObject({ ok: false, codigo: 'sin_permiso' });
    expect(puedeVerificarse(nueva, 'ana', true)).toEqual({ ok: true });
  });

  it('una verificada o inactiva no se verifica', () => {
    expect(puedeVerificarse({ estado: 'verificada', creadaPor: 'ana' }, 'beto', false).ok).toBe(false);
    expect(puedeVerificarse({ estado: 'inactiva', creadaPor: 'ana' }, 'beto', true).ok).toBe(false);
  });

  it('desactivar solo si no está inactiva', () => {
    expect(puedeDesactivarse('pendiente').ok).toBe(true);
    expect(puedeDesactivarse('verificada').ok).toBe(true);
    expect(puedeDesactivarse('inactiva').ok).toBe(false);
  });
});

describe('la cuenta sirve para pagar (§5.3)', () => {
  it('verificada, del mismo proveedor y de la misma moneda', () => {
    expect(cuentaSirveParaPagar(cuenta(), 'p1', 'PEN')).toEqual({ ok: true });
  });

  it('sin cuenta, de otro proveedor, de otra moneda, pendiente o inactiva: no', () => {
    expect(cuentaSirveParaPagar(null, 'p1', 'PEN').ok).toBe(false);
    expect(cuentaSirveParaPagar(cuenta({ proveedorId: 'p2' }), 'p1', 'PEN')).toMatchObject({ ok: false, mensaje: 'Esa cuenta es de otro proveedor.' });
    expect(cuentaSirveParaPagar(cuenta({ moneda: 'USD' }), 'p1', 'PEN').ok).toBe(false);
    expect(cuentaSirveParaPagar(cuenta({ estado: 'pendiente' }), 'p1', 'PEN')).toMatchObject({ ok: false });
    expect(cuentaSirveParaPagar(cuenta({ estado: 'inactiva' }), 'p1', 'PEN').ok).toBe(false);
  });
});

describe('asignar una cuenta a un pago', () => {
  it('puede estar pendiente, pero no inactiva ni de otro proveedor o moneda', () => {
    expect(cuentaPuedeAsignarse(cuenta({ estado: 'pendiente' }), 'p1', 'PEN')).toEqual({ ok: true });
    expect(cuentaPuedeAsignarse(cuenta(), 'p1', 'PEN')).toEqual({ ok: true });
    expect(cuentaPuedeAsignarse(cuenta({ estado: 'inactiva' }), 'p1', 'PEN').ok).toBe(false);
    expect(cuentaPuedeAsignarse(cuenta({ estado: 'pendiente', proveedorId: 'p2' }), 'p1', 'PEN').ok).toBe(false);
    expect(cuentaPuedeAsignarse(cuenta({ estado: 'pendiente', moneda: 'USD' }), 'p1', 'PEN').ok).toBe(false);
    expect(cuentaPuedeAsignarse(null, 'p1', 'PEN').ok).toBe(false);
  });
});
