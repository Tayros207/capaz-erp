import { calcularLineasDeMovimiento, type EntradaDe, type ProductoDto } from '@capaz/shared';
import type { MedioDePago } from '../logica.ts';

// El carrito del mostrador: venta rápida, pagada en el momento. Lógica pura.

export type Linea = { clave: string; productoId: string | null; descripcion: string; unidad: string; cantidadMilesimas: number; precioUnitarioMilesimas: number };

export const lineaDeProducto = (p: ProductoDto, clave: string): Linea => ({
  clave, productoId: p.id, descripcion: p.nombre, unidad: p.unidad, cantidadMilesimas: 1000, precioUnitarioMilesimas: p.precioUnitarioMilesimas,
});

/** Tocar otra vez un producto suma una unidad en vez de repetir la línea. */
export function agregar(carrito: readonly Linea[], p: ProductoDto, clave: string): Linea[] {
  const ya = carrito.find((l) => l.productoId === p.id);
  if (ya) return cambiarCantidad(carrito, ya.clave, ya.cantidadMilesimas + 1000);
  return [...carrito, lineaDeProducto(p, clave)];
}

/** Con cantidad cero o menos la línea se quita. */
export const cambiarCantidad = (carrito: readonly Linea[], clave: string, cantidadMilesimas: number): Linea[] =>
  carrito.flatMap((l) => (l.clave !== clave ? [l] : cantidadMilesimas > 0 ? [{ ...l, cantidadMilesimas }] : []));

export const cambiarPrecio = (carrito: readonly Linea[], clave: string, precioUnitarioMilesimas: number): Linea[] =>
  carrito.map((l) => (l.clave === clave ? { ...l, precioUnitarioMilesimas } : l));

const entradas = (carrito: readonly Linea[]) => carrito.map(({ productoId, descripcion, unidad, cantidadMilesimas, precioUnitarioMilesimas }) => ({ productoId, descripcion, unidad, cantidadMilesimas, precioUnitarioMilesimas }));

/** Subtotales y total con la misma cuenta del servidor. */
export const cuentaDelCarrito = (carrito: readonly Linea[]) => calcularLineasDeMovimiento(entradas(carrito));

/** Lo que hay que devolver; negativo es lo que todavía falta. */
export const vueltoDe = (totalCentimos: number, recibidoCentimos: number): number => recibidoCentimos - totalCentimos;

/** Con cuánto suelen pagar: el exacto y los redondeos hacia arriba a S/ 10, 20, 50, 100 y 200. */
export function montosSugeridos(totalCentimos: number): number[] {
  const redondos = [1000, 2000, 5000, 10_000, 20_000].map((billete) => Math.ceil(totalCentimos / billete) * billete);
  return [totalCentimos, ...new Set(redondos.filter((m) => m > totalCentimos))].slice(0, 4);
}

export function argumentosDeVenta(carrito: readonly Linea[], medioDePago: MedioDePago, cuentaId: string | undefined, contactoId: string | undefined): EntradaDe<'movimiento_registrar'> {
  const { totalCentimos } = cuentaDelCarrito(carrito);
  return {
    tipo: 'ingreso',
    montoCentimos: totalCentimos,
    medioDePago,
    ...(cuentaId && { cuentaId }),
    ...(contactoId && { contactoId }),
    descripcion: 'Venta de mostrador',
    lineas: entradas(carrito),
  };
}
