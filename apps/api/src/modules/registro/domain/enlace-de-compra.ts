import { ORIGEN_COMPROBANTE } from '@capaz/shared';
import { rechazada, type Regla } from './regla.js';

// El pago de una compra ya anotada: un egreso (al contado) o una deuda por pagar (al crédito), uno de los dos y una sola vez.

const PREFIJO_DE_COMPROBANTE = `${ORIGEN_COMPROBANTE}:`;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const esPagoDeCompra = (origenRef: string | null | undefined): origenRef is string => origenRef?.startsWith(PREFIJO_DE_COMPROBANTE) ?? false;

/** El primer comprobante de la cadena que cita `comprobante:<id>`; `null` si no es esa referencia o el id no tiene forma de id. */
export function comprobanteDeReferencia(origenRef: string | null | undefined): string | null {
  if (!esPagoDeCompra(origenRef)) return null;
  const id = origenRef.slice(PREFIJO_DE_COMPROBANTE.length);
  return UUID.test(id) ? id.toLowerCase() : null;
}

/** Una compra se paga con dinero que sale: ni un ingreso ni una deuda por cobrar. */
export const sentidoDelPago = (tipo: string): Regla =>
  tipo === 'egreso' || tipo === 'por_pagar' ? { ok: true } : rechazada('argumentos_invalidos', 'El pago de una compra es un egreso o una deuda por pagar.');
