import type { ComprobanteDto } from '@capaz/shared';
import { describe, expect, it } from 'vitest';
import { centimosSchema, formatearSoles, type PedidoDeListaDto } from '@capaz/shared';
import { liquidar } from '../contador/declaracion/liquidacion.ts';
import { argumentosDeComprobante, formularioDePedido, formularioVacio, igvConTasa, importesDeTotal, repartoDePedido, revisionDeImportes, validarComprobante, formularioDeCorreccion } from './formulario-comprobante.ts';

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
  it('la tasa de renta pasa de 30 %: el cálculo la ignora (usa la del régimen)', () => {
    expect(liquidar([], [], 'rmt', 0, 40_000).tasaDeRentaMilesimas).toBe(1_000);
    expect(liquidar([], [], 'rmt', 0, 0).tasaDeRentaMilesimas).toBe(0);
  });
  it('una compra con factura pide proveedor; con ticket no', () => {
    const compra = { ...formularioVacio('compra', '2026-11-10'), serie: 'E001', numero: '5', base: importesDeTotal(1_000).base, igv: importesDeTotal(1_000).igv };
    expect(validarComprobante(compra).contacto).toBeDefined();
    expect(validarComprobante({ ...compra, tipo: '12' }).contacto).toBeUndefined();
  });
});

describe('tasa de IGV y análisis en vivo', () => {
  const c = (n: number) => centimosSchema.parse(n);
  it('calcula el IGV de una base con la tasa elegida: 18 %, 10.5 % y 0 %', () => {
    expect(igvConTasa(10_000, 18_000)).toBe(1_800);
    expect(igvConTasa(10_000, 10_500)).toBe(1_050);
    expect(igvConTasa(10_000, 0)).toBe(0);
  });
  it('el total con IGV se separa con la tasa elegida y suma exacto', () => {
    expect(importesDeTotal(11_050, 10_500)).toEqual({ base: 10_000, igv: 1_050 });
    expect(importesDeTotal(11_800)).toEqual({ base: 10_000, igv: 1_800 });
  });
  it('el formulario nuevo parte con 18 %', () => {
    expect(formularioVacio('venta', '2026-11-10').tasaIgv).toBe(18_000);
  });
  it('analiza lo escrito: total, y si el IGV cuadra o no con la tasa', () => {
    expect(revisionDeImportes({ base: null, igv: c(0), noGravado: null, tasaIgv: 18_000 })).toBeNull();
    const bien = revisionDeImportes({ base: c(10_000), igv: c(1_800), noGravado: c(500), tasaIgv: 18_000 });
    expect(bien).toMatchObject({ cuadra: true });
    expect(bien?.texto).toContain(formatearSoles(12_300));
    const mal = revisionDeImportes({ base: c(10_000), igv: c(1_500), noGravado: null, tasaIgv: 18_000 });
    expect(mal).toMatchObject({ cuadra: false });
    expect(mal?.texto).toContain(formatearSoles(1_800));
    expect(mal?.texto).toContain('18 %');
    expect(revisionDeImportes({ base: c(10_000), igv: c(1_500), noGravado: null, tasaIgv: null })).toMatchObject({ cuadra: null });
  });
  it('tolera hasta S/ 0.10 de redondeo', () => {
    expect(revisionDeImportes({ base: c(10_000), igv: c(1_808), noGravado: null, tasaIgv: 18_000 })?.cuadra).toBe(true);
    expect(revisionDeImportes({ base: c(10_000), igv: c(1_812), noGravado: null, tasaIgv: 18_000 })?.cuadra).toBe(false);
  });
});

describe('formularioDeCorreccion', () => {
  const anotado = { id: 'c1', sentido: 'compra', tipo: '01', serie: 'F001', numero: '7', fechaEmision: '2026-11-28', periodo: '2026-12', contactoId: 'p1', contactoNombre: 'Papelera Sur', baseCentimos: 10_000, igvCentimos: 1_800, noGravadoCentimos: 0, moneda: 'PEN', tipoCambioMilesimas: null, modificaTipo: null, modificaSerie: null, modificaNumero: null, notas: 'papel' } as ComprobanteDto;

  it('devuelve al guardar lo mismo que estaba anotado, sin perder el mes de declaración', () => {
    expect(argumentosDeComprobante(formularioDeCorreccion(anotado))).toEqual({ sentido: 'compra', tipo: '01', serie: 'F001', numero: '7', fechaEmision: '2026-11-28', periodo: '2026-12', baseCentimos: 10_000, igvCentimos: 1_800, noGravadoCentimos: 0, moneda: 'PEN', contactoId: 'p1', notas: 'papel' });
  });

  it('propone la tasa solo si el IGV anotado cuadra con ella', () => {
    expect(formularioDeCorreccion(anotado).tasaIgv).toBe(18_000);
    expect(formularioDeCorreccion({ ...anotado, igvCentimos: 1_050 }).tasaIgv).toBe(10_500);
    expect(formularioDeCorreccion({ ...anotado, igvCentimos: 500 }).tasaIgv).toBeNull();
  });

  it('la tasa reducida es la del día del comprobante: 15 % desde enero de 2027', () => {
    const de2027 = { ...anotado, fechaEmision: '2027-01-10', periodo: '2027-01' };
    expect(formularioDeCorreccion({ ...de2027, igvCentimos: 1_500 }).tasaIgv).toBe(15_000);
    expect(formularioDeCorreccion({ ...de2027, igvCentimos: 1_050 }).tasaIgv).toBeNull();
  });

  it('una boleta conserva si salió con el RUC; si nadie lo anotó, sigue sin dato', () => {
    const boleta = { ...anotado, tipo: '03' as const };
    expect(argumentosDeComprobante(formularioDeCorreccion({ ...boleta, conRucDelComprador: true }))).toMatchObject({ conRucDelComprador: true });
    expect(argumentosDeComprobante(formularioDeCorreccion({ ...boleta, conRucDelComprador: null }))).not.toHaveProperty('conRucDelComprador');
    expect(argumentosDeComprobante(formularioDeCorreccion({ ...anotado, conRucDelComprador: true }))).not.toHaveProperty('conRucDelComprador');
  });
});
