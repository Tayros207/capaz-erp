import { formatearSoles } from '@capaz/shared';
import type { TipoDeDeuda } from './codigos.js';
import type { EstadoDeDeuda } from './deuda.js';
import { rechazada, type Regla } from './regla.js';

// Constancia de cancelación: solo se certifica una cuenta por cobrar pagada del todo.

export const CLAVE_DE_CONSTANCIA = 'registro.constancia';

/** `CC-2026-0001`: cuatro cifras (un número mayor conserva todas sus cifras). */
export const codigoDeConstancia = (anio: number, numero: number): string => `CC-${anio}-${String(numero).padStart(4, '0')}`;

export type DeudaPorCertificar = { tipo: TipoDeDeuda; estado: EstadoDeDeuda; totalCentimos: number; abonadoCentimos: number };

export function puedeCertificarse(d: DeudaPorCertificar): Regla {
  if (d.tipo !== 'por_cobrar') return rechazada('conflicto', 'La constancia de cancelación es solo para lo que te deben (cuentas por cobrar).');
  if (d.estado === 'anulada') return rechazada('conflicto', 'Esa deuda está anulada: no hay nada que certificar.');
  if (d.estado !== 'pagada') return rechazada('conflicto', `Todavía falta cobrar ${formatearSoles(d.totalCentimos - d.abonadoCentimos)}: la constancia se emite con el saldo en cero.`);
  return { ok: true };
}
