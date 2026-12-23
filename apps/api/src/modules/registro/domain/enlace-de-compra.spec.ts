import { describe, expect, it } from 'vitest';
import { comprobanteDeReferencia, esPagoDeCompra, sentidoDelPago } from './enlace-de-compra.js';
import { puedeCorregirse } from './correccion.js';

const ID = '0192f0c4-7b1e-7000-8000-000000000001';

describe('enlace de una compra con su pago', () => {
  it('reconoce la referencia y descarta lo que no lo es', () => {
    expect(comprobanteDeReferencia(`comprobante:${ID}`)).toBe(ID);
    expect(comprobanteDeReferencia('comprobante:x')).toBeNull();
    expect(comprobanteDeReferencia(`pedido:${ID}`)).toBeNull();
    expect(comprobanteDeReferencia(null)).toBeNull();
    expect(esPagoDeCompra('comprobante:x')).toBe(true);
    expect(esPagoDeCompra(undefined)).toBe(false);
  });

  it('una compra se paga con un egreso o con una deuda por pagar', () => {
    expect(sentidoDelPago('egreso').ok).toBe(true);
    expect(sentidoDelPago('por_pagar').ok).toBe(true);
    expect(sentidoDelPago('ingreso').ok).toBe(false);
    expect(sentidoDelPago('por_cobrar').ok).toBe(false);
  });

  it('el egreso de una compra se corrige como uno suelto; el de otro módulo, no', () => {
    expect(puedeCorregirse({ estado: 'activo', deudaId: null, origenRef: `comprobante:${ID}` }).ok).toBe(true);
    expect(puedeCorregirse({ estado: 'activo', deudaId: null, origenRef: 'importacion:7' }).ok).toBe(false);
  });
});
