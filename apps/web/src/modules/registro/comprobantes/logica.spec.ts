import { describe, expect, it } from 'vitest';
import type { Yo } from '@capaz/shared';
import { enlaceDeFactura, estadoDeFacturasDeCompras, importeEnMoneda, coincide } from './logica.ts';

const yo = (...modulos: Array<{ codigo: string; motivo: string; puedeEntrar: boolean }>) =>
  ({ modulos: modulos.map((m) => ({ codigo: m.codigo, acceso: { motivo: m.motivo, puedeEntrar: m.puedeEntrar, alcance: 'todos' } })) }) as unknown as Yo;

describe('importeEnMoneda', () => {
  it('en soles lleva el símbolo; en otra moneda, su código y sin pasarlo a soles', () => {
    expect(importeEnMoneda(118_000, 'PEN')).toBe('S/ 1,180.00');
    expect(importeEnMoneda(118_000, 'USD')).toBe('USD 1,180.00');
  });
});

describe('enlaceDeFactura', () => {
  it('lleva a la orden si la factura la tiene; si no, a la lista de facturas', () => {
    expect(enlaceDeFactura({ ordenId: 'o1' })).toBe('/m/compras/o1');
    expect(enlaceDeFactura({ ordenId: null })).toBe('/m/compras/facturas');
  });
});

describe('estadoDeFacturasDeCompras', () => {
  it('sin el módulo contratado no hay nada que decir', () => {
    expect(estadoDeFacturasDeCompras(yo({ codigo: 'compras', motivo: 'no_contratado', puedeEntrar: false }), null)).toBe('sin_modulo');
    expect(estadoDeFacturasDeCompras(yo({ codigo: 'registro', motivo: 'activo', puedeEntrar: true }), null)).toBe('sin_modulo');
    expect(estadoDeFacturasDeCompras(null, null)).toBe('sin_modulo');
  });

  it('la empresa lo tiene y la persona no entra: sin acceso (lo que ve no las incluye)', () => {
    for (const motivo of ['sin_asignar', 'suspendido']) expect(estadoDeFacturasDeCompras(yo({ codigo: 'compras', motivo, puedeEntrar: false }), null)).toBe('sin_acceso');
  });

  it('con acceso: leídas si llegaron; error si no se pudieron leer', () => {
    const conAcceso = yo({ codigo: 'compras', motivo: 'activo', puedeEntrar: true });
    expect(estadoDeFacturasDeCompras(conAcceso, [])).toBe('leidas');
    expect(estadoDeFacturasDeCompras(conAcceso, null)).toBe('error');
  });
});

describe('coincide', () => {
  it('busca sin distinguir tildes, mayúsculas ni comas de millares', () => {
    expect(coincide('electricos', ['Eléctricos Indeco'])).toBe(true);
    expect(coincide('3,871', ['F102-1065', '3871.58'])).toBe(true);
    expect(coincide('  ', ['x'])).toBe(true);
    expect(coincide('pavco', ['Indeco'])).toBe(false);
  });
});
