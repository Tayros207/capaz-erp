import { describe, expect, it } from 'vitest';
import type { ProductoDto } from '@capaz/shared';
import { agregar, argumentosDeVenta, cambiarCantidad, cuentaDelCarrito, montosSugeridos, vueltoDe } from './logica.ts';

const producto = (id: string, nombre: string, precioUnitarioMilesimas: number) => ({ id, nombre, unidad: 'unidad', precioUnitarioMilesimas }) as ProductoDto;
const copia = producto('p1', 'Copia A4', 100); // S/ 0.10
const volante = producto('p2', 'Volantes millar', 120_000); // S/ 120.00

describe('carrito del mostrador', () => {
  it('tocar dos veces un producto suma, no repite', () => {
    const c = agregar(agregar([], copia, 'a'), copia, 'b');
    expect(c).toHaveLength(1);
    expect(c[0]!.cantidadMilesimas).toBe(2000);
  });

  it('calcula el total como el servidor y quita la línea al llegar a cero', () => {
    const c = agregar(agregar([], copia, 'a'), volante, 'b');
    expect(cuentaDelCarrito(c).totalCentimos).toBe(12_010);
    expect(cambiarCantidad(c, 'a', 0).map((l) => l.productoId)).toEqual(['p2']);
  });

  it('dice el vuelto y propone billetes mayores que el total', () => {
    expect([vueltoDe(1250, 2000), vueltoDe(1250, 1000)]).toEqual([750, -250]);
    expect(montosSugeridos(1250)).toEqual([1250, 2000, 5000, 10_000]);
    expect(montosSugeridos(88_090)).toEqual([88_090, 89_000, 90_000, 100_000]);
  });

  it('arma un ingreso con sus líneas y solo lo que se eligió', () => {
    const a = argumentosDeVenta(agregar([], volante, 'a'), 'yape', undefined, 'c9');
    expect(a).toMatchObject({ tipo: 'ingreso', montoCentimos: 12_000, medioDePago: 'yape', contactoId: 'c9' });
    expect(a).not.toHaveProperty('cuentaId');
    expect(a.lineas?.[0]).not.toHaveProperty('clave');
  });
});
