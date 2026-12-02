import { sumarDias, type EntradaDe } from '@capaz/shared';
import { formatearCantidad, milesimasATexto } from '../../../shared/formato/milesimas.ts';
import { formatearSoles } from '../../../shared/formato/soles.ts';
import type { MedioDePago } from '../logica.ts';
import { cuentaDelCarrito, type Linea } from './logica.ts';

// Vender fiado: lo que no paga queda como deuda «por cobrar»; si deja algo a cuenta, ese dinero entra en el mismo paso.

/** Con qué se puede pagar en el mostrador. */
export const MEDIOS: MedioDePago[] = ['efectivo', 'yape', 'plin', 'tarjeta', 'transferencia'];

export const PLAZOS = [
  { valor: '7', texto: 'En 7 días' },
  { valor: '15', texto: 'En 15 días' },
  { valor: '30', texto: 'En 30 días' },
  { valor: 'sin', texto: 'Sin fecha' },
] as const;
export type Plazo = (typeof PLAZOS)[number]['valor'];

export const venceSegun = (plazo: Plazo, hoy: string): string | null => (plazo === 'sin' ? null : sumarDias(hoy, Number(plazo)));

const recortar = (texto: string, maximo: number): string => (texto.length <= maximo ? texto : `${texto.slice(0, maximo - 1)}…`);

/** La deuda no guarda líneas: lo que se llevó queda escrito en su concepto. */
export const conceptoDeFiado = (carrito: readonly Linea[]): string =>
  recortar(`Mostrador: ${carrito.map((l) => `${formatearCantidad(l.cantidadMilesimas)} × ${l.descripcion.trim()}`).join(', ')}`, 200);

/** Y con precios, en las notas. */
export const detalleDeFiado = (carrito: readonly Linea[]): string =>
  recortar(
    cuentaDelCarrito(carrito)
      .lineas.map((l) => `${formatearCantidad(l.cantidadMilesimas)} × ${l.descripcion} a S/ ${milesimasATexto(l.precioUnitarioMilesimas)} = ${formatearSoles(l.subtotalCentimos)}`)
      .join('\n'),
    2000,
  );

export type DatosDeFiado = { contactoId: string; aCuentaCentimos: number; medioDePago: MedioDePago; cuentaId: string | undefined; venceEn: string | null };

export type PedidoDeFiado =
  | { herramienta: 'deuda_crear'; args: EntradaDe<'deuda_crear'> }
  | { herramienta: 'deuda_crear_con_adelanto'; args: EntradaDe<'deuda_crear_con_adelanto'> };

export function argumentosDeFiado(carrito: readonly Linea[], d: DatosDeFiado): PedidoDeFiado {
  const base = {
    tipo: 'por_cobrar' as const,
    contactoId: d.contactoId,
    concepto: conceptoDeFiado(carrito),
    notas: detalleDeFiado(carrito),
    totalCentimos: cuentaDelCarrito(carrito).totalCentimos,
    venceEn: d.venceEn,
  };
  if (d.aCuentaCentimos <= 0) return { herramienta: 'deuda_crear', args: base };
  return {
    herramienta: 'deuda_crear_con_adelanto',
    args: { ...base, adelantoCentimos: d.aCuentaCentimos, medioDePago: d.medioDePago, ...(d.cuentaId && { cuentaId: d.cuentaId }) },
  };
}
