import { describe, expect, it } from 'vitest';
import { centimosSchema, type ComprobanteDto, type FacturaDto, type PagoDeCompraDto } from '@capaz/shared';
import {
  admiteEnlaces, argumentosDeDeuda, argumentosDeEgreso, argumentosDeEntrada, avisoDeCostos, avisoDeEfectivo, costosDeEntrada, diferenciaDelPago, erroresDeEntrada, estadoDeLaCompra,
  filaDeEntradaVacia, formularioDePago, lugarDeLaCompra, validarPago, type FilaDeEntrada,
} from './logica-de-la-compra.ts';

const HOY = '2026-12-23';
const boleta = (extra: Partial<ComprobanteDto> = {}) => ({
  id: 'c2', primeroId: 'c1', sentido: 'compra', tipo: '03', serie: 'B001', numero: '45', fechaEmision: '2026-12-10', fechaVencimiento: null, contactoId: 'p1', contactoNombre: 'Bodega Rosita',
  totalCentimos: 11_800, moneda: 'PEN', tipoCambioMilesimas: null, origenTipo: null, origenId: null, estado: 'vigente', ...extra,
}) as ComprobanteDto;
const fila = (id: number, extra: Partial<FilaDeEntrada> = {}): FilaDeEntrada => ({ ...filaDeEntradaVacia(id), articulo: { id: `a${id}`, nombre: 'Papel' }, unidad: 'paquete', cantidad: 10_000, ...extra });
const c = (n: number) => centimosSchema.parse(n);
const pago = (extra: Partial<PagoDeCompraDto> = {}): PagoDeCompraDto => ({ clase: 'egreso', id: 'm1', codigo: 'MOV-2026-000001', fecha: HOY, montoCentimos: 11_800, pagadoCentimos: 11_800, saldoCentimos: 0, venceEn: null, ...extra });

describe('qué le falta a una compra', () => {
  it('completa, sin almacén y con el pago pendiente', () => {
    expect(estadoDeLaCompra({ entradas: [{}], inventario: 'si', pago: pago() })).toEqual({ almacen: 'completo', pago: 'pagado' });
    expect(estadoDeLaCompra({ entradas: [], inventario: 'si', pago: pago() })).toEqual({ almacen: 'falta', pago: 'pagado' });
    expect(estadoDeLaCompra({ entradas: [{}], inventario: 'si', pago: pago({ clase: 'deuda', saldoCentimos: 5_000 }) })).toEqual({ almacen: 'completo', pago: 'por_pagar' });
    expect(estadoDeLaCompra({ entradas: null, inventario: 'no_aplica', pago: null })).toEqual({ almacen: 'no_aplica', pago: 'falta' });
  });

  it('solo una compra vigente que no sea nota de crédito', () => {
    expect(admiteEnlaces(boleta())).toBe(true);
    expect([admiteEnlaces(boleta({ tipo: '07' })), admiteEnlaces(boleta({ sentido: 'venta' })), admiteEnlaces(boleta({ estado: 'anulado' }))]).toEqual([false, false, false]);
  });

  it('la que viene de una orden recibida se lleva allá, no se duplica aquí', () => {
    const deCompras = boleta({ origenTipo: 'factura_de_proveedor', origenId: 'f1' });
    expect(lugarDeLaCompra(boleta(), null).clase).toBe('aqui');
    expect(lugarDeLaCompra(deCompras, { ordenId: 'o1', ordenCodigo: 'OC-1' } as FacturaDto).clase).toBe('orden');
    expect(lugarDeLaCompra(deCompras, { ordenId: null } as FacturaDto).clase).toBe('aqui');
    expect(lugarDeLaCompra(deCompras, undefined).clase).toBe('compras');
  });

  it('dice si el pago no cuadra con el comprobante', () => {
    expect(diferenciaDelPago(boleta(), pago())).toBeNull();
    expect(diferenciaDelPago(boleta(), pago({ montoCentimos: 10_000 }))).toContain('S/ 118.00');
    expect(diferenciaDelPago(boleta({ moneda: 'USD' }), pago({ montoCentimos: 10_000 }))).toBeNull();
  });
});

describe('¿qué entró al almacén?', () => {
  it('el costo por unidad es el total entre la cantidad, y el enlace usa el primero de la cadena', () => {
    expect(argumentosDeEntrada(boleta(), [fila(1), filaDeEntradaVacia(2)])).toEqual({
      origenTipo: 'comprobante', origenId: 'c1', motivo: 'Compra con Boleta de venta B001-45 de Bodega Rosita',
      lineas: [{ articuloId: 'a1', cantidadMilesimas: 10_000, costoUnitarioMilesimas: 11_800 }],
    });
  });

  it('con dos cosas, la que no tiene importe se lleva el resto; con dos sin importe no se inventa', () => {
    expect(costosDeEntrada([fila(1, { importe: c(8_000) }), fila(2, { cantidad: 2_000 })], 11_800).map((x) => x.costo)).toEqual([8_000, 19_000]);
    expect(avisoDeCostos([fila(1), fila(2)], 11_800)).toContain('sin costo');
    expect(argumentosDeEntrada(boleta(), [fila(1), fila(2)]).lineas.every((l) => l.costoUnitarioMilesimas === undefined)).toBe(true);
  });

  it('avisa si los importes pasan del comprobante o si falta el tipo de cambio', () => {
    expect(avisoDeCostos([fila(1, { importe: c(20_000) })], 11_800)).toContain('S/ 200.00');
    expect(avisoDeCostos([fila(1)], null)).toContain('tipo de cambio');
    expect(avisoDeCostos([fila(1)], 11_800)).toBeNull();
  });

  it('señala qué falta escribir', () => {
    expect(erroresDeEntrada([filaDeEntradaVacia(1), filaDeEntradaVacia(2)])).toEqual(new Map([[1, { articulo: 'Elige qué entró.', cantidad: 'Escribe cuánto entró.' }]]));
    expect(erroresDeEntrada([fila(1)]).size).toBe(0);
  });
});

describe('¿cómo se pagó?', () => {
  it('nace al contado por el total; con vencimiento, al crédito', () => {
    expect(formularioDePago(boleta(), HOY)).toMatchObject({ forma: 'contado', monto: 11_800, fecha: '2026-12-10' });
    expect(formularioDePago(boleta({ fechaVencimiento: '2027-01-10' }), HOY)).toMatchObject({ forma: 'credito', venceEn: '2027-01-10' });
    expect(formularioDePago(boleta({ moneda: 'USD', totalCentimos: 10_000, tipoCambioMilesimas: 3_715 }), HOY).monto).toBe(37_150);
  });

  it('arma el egreso y la deuda enlazados a la compra', () => {
    const f = formularioDePago(boleta(), HOY);
    expect(argumentosDeEgreso(boleta(), f)).toMatchObject({ tipo: 'egreso', montoCentimos: 11_800, contactoId: 'p1', origenRef: 'comprobante:c1' });
    expect(argumentosDeDeuda(boleta(), { ...f, forma: 'credito', venceEn: '2027-01-10' })).toMatchObject({ tipo: 'por_pagar', contactoId: 'p1', totalCentimos: 11_800, venceEn: '2027-01-10', origenTipo: 'comprobante', origenId: 'c1' });
  });

  it('una deuda pide proveedor; el pago no puede ser futuro', () => {
    const f = formularioDePago(boleta({ contactoId: null }), HOY);
    expect(validarPago(f, boleta(), HOY)).toEqual({});
    expect(validarPago({ ...f, forma: 'credito' }, boleta(), HOY)).toHaveProperty('proveedor');
    expect(validarPago({ ...f, fecha: '2026-12-24' }, boleta(), HOY)).toHaveProperty('fecha');
    expect(validarPago({ ...f, monto: null }, boleta(), HOY)).toHaveProperty('monto');
  });

  it('en efectivo avisa desde S/ 2,000 o US$ 500, mirando el total del comprobante', () => {
    const efectivo = { forma: 'contado', medioDePago: 'efectivo' } as const;
    expect(avisoDeEfectivo(boleta({ totalCentimos: 199_999 }), efectivo)).toBeNull();
    expect(avisoDeEfectivo(boleta({ totalCentimos: 200_000 }), efectivo)).toContain('S/ 2,000');
    expect(avisoDeEfectivo(boleta({ totalCentimos: 50_000, moneda: 'USD' }), efectivo)).not.toBeNull();
    expect(avisoDeEfectivo(boleta({ totalCentimos: 200_000 }), { forma: 'contado', medioDePago: 'transferencia' })).toBeNull();
  });
});
