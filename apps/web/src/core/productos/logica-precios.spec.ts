import { describe, expect, it } from 'vitest';
import type { PrecioDeProveedorDto } from '@capaz/shared';
import {
  argumentosDePrecio,
  FORMULARIO_DE_PRECIO_VACIO,
  formatearDia,
  formatearPorUnidad,
  formularioDesdePrecio,
  textoDePresentacion,
  validarPrecio,
  type FormularioDePrecio,
} from './logica-precios.ts';

const resma: PrecioDeProveedorDto = {
  id: 'p1', productoId: 'pr', productoNombre: 'Couché 150 g', productoTipo: 'producto', productoUnidad: 'pliego',
  proveedorId: 'pv', proveedorNombre: 'Papelera', codigoProveedor: null, descripcionProveedor: null,
  presentacion: 'resma', contenidoMilesimas: 500_000, cantidadMinimaMilesimas: 1000, precioMilesimas: 95_000,
  porUnidadDiezmilesimas: 1900, moneda: 'PEN', incluyeIgv: true, vigenteDesde: '2026-01-10', nota: null,
  estado: 'vigente', anuladoEn: null, creadoEn: '2026-01-10T00:00:00.000Z',
};

const completo: FormularioDePrecio = { ...FORMULARIO_DE_PRECIO_VACIO, producto: { id: 'pr', nombre: 'Couché', unidad: 'pliego' }, proveedor: { id: 'pv', nombre: 'Papelera' }, precioMilesimas: 450 };

describe('textos de un precio', () => {
  it('muestra de dos a cuatro decimales por unidad y la moneda', () => {
    expect(formatearPorUnidad(1900, 'PEN')).toBe('S/ 0.19');
    expect(formatearPorUnidad(350, 'USD')).toBe('US$ 0.035');
    expect(formatearPorUnidad(12_000_000, 'PEN')).toBe('S/ 1,200.00');
  });

  it('el día no se corre por la zona horaria', () => {
    expect(formatearDia('2026-01-10')).toBe('10/01/2026');
  });

  it('dice cómo lo vende el proveedor', () => {
    expect(textoDePresentacion(resma)).toContain('resma de 500');
    expect(textoDePresentacion({ ...resma, presentacion: 'pliego', contenidoMilesimas: 1000 })).toBe('por pliego');
    expect(textoDePresentacion({ ...resma, cantidadMinimaMilesimas: 10_000 })).toContain('desde 10');
  });
});

describe('formulario de precio', () => {
  it('pide producto, proveedor y precio', () => {
    expect(Object.keys(validarPrecio(FORMULARIO_DE_PRECIO_VACIO)).sort()).toEqual(['precio', 'producto', 'proveedor']);
    expect(validarPrecio(completo)).toEqual({});
  });

  it('otra presentación pide lo que trae y un producto nuevo pide su unidad', () => {
    expect(validarPrecio({ ...completo, presentacion: 'paquete' }).contenido).toBeDefined();
    expect(validarPrecio({ ...completo, presentacion: 'Pliego' }).contenido).toBeUndefined();
    expect(validarPrecio({ ...completo, producto: null, productoNuevo: { nombre: 'Folcote', tipo: 'producto', unidad: '' } }).unidad).toBeDefined();
  });

  it('no envía presentación cuando es la unidad del producto', () => {
    const suelto = argumentosDePrecio({ ...completo, presentacion: 'pliego', contenidoMilesimas: 500_000 }, 'pr', 'pv');
    expect(suelto).not.toHaveProperty('presentacion');
    expect(suelto).not.toHaveProperty('contenidoMilesimas');
    expect(argumentosDePrecio({ ...completo, presentacion: 'resma', contenidoMilesimas: 500_000 }, 'pr', 'pv')).toMatchObject({ presentacion: 'resma', contenidoMilesimas: 500_000, codigoProveedor: null });
  });

  it('al cambiar un precio conserva los datos y rige desde hoy', () => {
    const f = formularioDesdePrecio(resma);
    expect(f).toMatchObject({ presentacion: 'resma', contenidoMilesimas: 500_000, precioMilesimas: 95_000, vigenteDesde: '' });
    expect(argumentosDePrecio(f, 'pr', 'pv')).not.toHaveProperty('vigenteDesde');
    expect(formularioDesdePrecio({ ...resma, estado: 'programado' }).vigenteDesde).toBe('2026-01-10');
  });
});
