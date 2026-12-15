import { ESTADOS_VIVOS_DE_PAGO, type EstadoDePagoAProveedor } from '@capaz/shared';
import { rechazadaDePago, type ReglaDePago } from './regla.js';

// Máquina de estados de un pago (D3). «Fallido» no es un estado: el pago vuelve a `pendiente` y se saca del lote.

export type EstadoDePago = EstadoDePagoAProveedor;

const TRANSICIONES: Readonly<Record<EstadoDePago, readonly EstadoDePago[]>> = {
  pendiente: ['aprobado', 'rechazado', 'anulado'],
  aprobado: ['en_lote', 'rechazado', 'anulado'],
  en_lote: ['pagado', 'pendiente', 'aprobado'],
  pagado: [],
  rechazado: ['pendiente'],
  anulado: [],
};

const NOMBRE: Readonly<Record<EstadoDePago, string>> = {
  pendiente: 'pendiente',
  aprobado: 'aprobado',
  en_lote: 'en un lote',
  pagado: 'pagado',
  rechazado: 'rechazado',
  anulado: 'anulado',
};

export const nombreDeEstadoDePago = (estado: EstadoDePago): string => NOMBRE[estado];

/** Puede pasar de un estado a otro. */
export function puedePasar(desde: EstadoDePago, hasta: EstadoDePago): ReglaDePago {
  if (TRANSICIONES[desde].includes(hasta)) return { ok: true };
  return rechazadaDePago('conflicto', `Un pago ${NOMBRE[desde]} no puede pasar a ${NOMBRE[hasta]}.`);
}

/** Pendiente, aprobado o en lote: todavía puede pagarse, así que su monto sigue comprometido. */
export const estaVivo = (estado: EstadoDePago): boolean => (ESTADOS_VIVOS_DE_PAGO as readonly string[]).includes(estado);

/** Solo un pago pendiente o rechazado se edita; un rechazado vuelve a pendiente. */
export function puedeEditarse(estado: EstadoDePago): ReglaDePago {
  if (estado === 'pendiente' || estado === 'rechazado') return { ok: true };
  return rechazadaDePago('conflicto', `Un pago ${NOMBRE[estado]} no se edita: solo los pendientes o rechazados.`);
}

/** Solo desde pendiente o aprobado. Nada se borra: queda anulado con su motivo. */
export function puedeAnularse(estado: EstadoDePago): ReglaDePago {
  if (estado === 'pendiente' || estado === 'aprobado') return { ok: true };
  return rechazadaDePago('conflicto', `Un pago ${NOMBRE[estado]} no se anula: solo los pendientes o aprobados.`);
}

export function puedeRechazarse(estado: EstadoDePago): ReglaDePago {
  return puedePasar(estado, 'rechazado');
}
