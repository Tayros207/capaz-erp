import { formatearSoles, type FacturaDto, type Yo } from '@capaz/shared';
import { accesoA, motivoDeAcceso } from '../../../shared/sesion/acceso.ts';
import { rangoDelMes } from '../contador/logica.ts';
import { diaEnZona } from '../logica.ts';

// Fechas de la pantalla de comprobantes. Lógica pura.

/** El mes de hoy en la zona de la empresa, `AAAA-MM`. */
export const mesDeHoy = (): string => diaEnZona(new Date()).slice(0, 7);

/** El día con que se abre una fila: hoy si el mes abierto es el actual; si es uno pasado, su último día. */
export function diaDeAnotar(mes: string, hoy: string = diaEnZona(new Date())): string {
  return hoy.startsWith(mes) ? hoy : rangoDelMes(mes).hasta;
}

export const mesValido = (mes: string): boolean => /^\d{4}-(0[1-9]|1[0-2])$/.test(mes);

/** Un importe con su moneda: en soles `S/ 1,180.00`; en otra, `USD 1,180.00` (sin pasarlo a soles: no se sabe a cuánto está). */
export const importeEnMoneda = (centimos: number, moneda: string): string => (moneda === 'PEN' ? formatearSoles(centimos) : `${moneda} ${formatearSoles(centimos).replace('S/ ', '')}`);

/** A dónde lleva «Ver en Compras»: la orden de la factura si la tiene; si no, la lista de facturas. */
export const enlaceDeFactura = (f: Pick<FacturaDto, 'ordenId'>): string => (f.ordenId ? `/m/compras/${f.ordenId}` : '/m/compras/facturas');

/**
 * Qué pasó con las facturas del módulo Compras al armar el registro del mes:
 * `sin_modulo` la empresa no tiene Compras (no hay nada que decir), `sin_acceso` la empresa lo tiene y esta persona no entra,
 * `error` no se pudieron leer, `leidas` entraron.
 */
export type EstadoDeFacturas = 'sin_modulo' | 'sin_acceso' | 'error' | 'leidas';
export function estadoDeFacturasDeCompras(yo: Yo | null | undefined, facturas: readonly unknown[] | null): EstadoDeFacturas {
  const motivo = motivoDeAcceso(yo, 'compras');
  if (motivo === null || motivo === 'no_contratado') return 'sin_modulo';
  if (!accesoA(yo, 'compras')) return 'sin_acceso';
  return facturas === null ? 'error' : 'leidas';
}

const sinTildes = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** ¿Alguno de los textos de la fila contiene lo buscado? Sin distinguir tildes ni mayúsculas; vacío coincide con todo. */
export function coincide(buscado: string, textos: readonly string[]): boolean {
  const q = sinTildes(buscado.trim()).replaceAll(',', '');
  return q === '' || textos.some((t) => sinTildes(t).replaceAll(',', '').includes(q));
}
