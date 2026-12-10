import { describe, expect, it } from 'vitest';
import type { PedidoDeListaDto } from '@capaz/shared';
import { argumentosDeComprobante, formularioDePedido, formularioVacio, importesDeTotal, leerTasa, repartoDePedido, validarComprobante } from './formulario-comprobante.ts';

const pedido = (c: Partial<PedidoDeListaDto>) => ({ id: 'p1', codigo: 'PED-1', clienteId: 'k1', clienteNombre: 'Cliente SAC', subtotalCentimos: 10_000, igvCentimos: 1_800, ...c }) as PedidoDeListaDto;

describe('anotar el comprobante de un pedido', () => {
  it('un pedido con IGV al 18 % entra como base gravada e IGV', () => {
    expect(repartoDePedido(10_000, 1_800)).toEqual({ base: 10_000, igv: 1_800, noGravado: 0, mixto: false });
  });
  it('un pedido sin IGV va entero como no gravado, sin disparar la alerta del 18 %', () => {
    const f = formularioDePedido(pedido({ subtotalCentimos: 5_000, igvCentimos: 0 }), undefined, '2026-11-20');
    expect(f).toMatchObject({ base: 0, igv: 0, noGravado: 5_000, tipo: '03' });
    expect(f.aviso).toContain('no lleva IGV');
  });
  it('un pedido con productos con y sin IGV separa lo gravado a partir de su IGV', () => {
    const r = repartoDePedido(20_000, 1_800);
    expect(r).toEqual({ base: 10_000, igv: 1_800, noGravado: 10_000, mixto: true });
    expect(formularioDePedido(pedido({ subtotalCentimos: 20_000, igvCentimos: 1_800 }), undefined, '2026-11-20').aviso).toContain('mezcla');
  });
  it('con RUC válido del cliente propone factura', () => {
    expect(formularioDePedido(pedido({}), 'RUC 20100070970', '2026-11-20').tipo).toBe('01');
  });
});

describe('importes', () => {
  it('el total con IGV se separa al 18 % y suma exacto', () => {
    expect(importesDeTotal(11_800)).toEqual({ base: 10_000, igv: 1_800 });
    const { base, igv } = importesDeTotal(10_001);
    expect(base + igv).toBe(10_001);
  });
  it('valida serie, número e importes, y arma lo que se envía', () => {
    const f = { ...formularioDePedido(pedido({}), 'RUC 20100070970', '2026-11-20'), serie: 'f001', numero: '125' };
    expect(validarComprobante(f)).toEqual({});
    expect(argumentosDeComprobante(f)).toMatchObject({ sentido: 'venta', tipo: '01', serie: 'F001', numero: '125', baseCentimos: 10_000, igvCentimos: 1_800, noGravadoCentimos: 0, origenTipo: 'pedido', origenId: 'p1' });
    expect(Object.keys(validarComprobante({ ...f, serie: '', numero: 'x' }))).toEqual(['serie', 'numero']);
  });
});

describe('tasa del pago a cuenta y proveedor', () => {
  it('acepta 0 y comas, deja vacío como «la del régimen» y marca lo inválido', () => {
    expect(leerTasa('')).toEqual({ valor: null });
    expect(leerTasa('0')).toEqual({ valor: 0 });
    expect(leerTasa('1,5')).toEqual({ valor: 1500 });
    expect(leerTasa('abc').error).toBeDefined();
    expect(leerTasa('40').error).toBeDefined();
  });
  it('una compra con factura pide proveedor; con ticket no', () => {
    const compra = { ...formularioVacio('compra', '2026-11-10'), serie: 'E001', numero: '5', base: importesDeTotal(1_000).base, igv: importesDeTotal(1_000).igv };
    expect(validarComprobante(compra).contacto).toBeDefined();
    expect(validarComprobante({ ...compra, tipo: '12' }).contacto).toBeUndefined();
  });
});
