import type { MonedaDePago } from '@capaz/shared';
import { cuentaSirveParaPagar, type CuentaParaPagar } from './cuentas-de-proveedor.js';
import { cabeEnElTopePorDia, cabeEnElTopePorPago, necesitaSegundaAprobacion, type LimitesDePago } from './pagos-limites.js';
import { nombreDeEstadoDePago, type EstadoDePago } from './pagos-estados.js';
import { rechazadaDePago, type ReglaDePago } from './regla.js';

// Reglas de aprobación de un pago (§5.2, D5, D8). Quién programó no aprueba, salvo el modo de un solo usuario; sobre el umbral
// hacen falta dos aprobadores distintos, salvo ese modo; el tope por pago y el tope por día se cumplen SIEMPRE.

export type PagoPorAprobar = {
  estado: EstadoDePago;
  montoCentimos: number;
  moneda: MonedaDePago;
  creadoPor: string;
  /** Quiénes aprobaron en la ronda en curso. */
  aprobadores: readonly string[];
  proveedorId: string;
};

export type DatosDeAprobacion = {
  pago: PagoPorAprobar;
  aprobador: string;
  limites: LimitesDePago;
  unSoloUsuario: boolean;
  /** Lo aprobado, en lote o pagado ese día en esa moneda, sin contar este pago. */
  comprometidoDelDiaCentimos: number;
  cuenta: CuentaParaPagar | null;
};

export type ResultadoDeAprobacion = {
  /** Los aprobadores de la ronda con este incluido. */
  aprobadores: string[];
  /** `aprobado` cuando se completó la ronda; `pendiente` si falta la segunda persona. */
  estado: 'pendiente' | 'aprobado';
  necesarias: 1 | 2;
  faltan: number;
};

/** Cuántas personas deben aprobar este pago. */
export function aprobacionesNecesarias(montoCentimos: number, limites: LimitesDePago, unSoloUsuario: boolean): 1 | 2 {
  return !unSoloUsuario && necesitaSegundaAprobacion(montoCentimos, limites) ? 2 : 1;
}

/** Solo se aprueba un pago pendiente (el que ya tiene una de dos aprobaciones sigue pendiente). */
export function soloSeApruebaPendiente(estado: EstadoDePago): ReglaDePago {
  if (estado === 'pendiente') return { ok: true };
  return rechazadaDePago('conflicto', `Ese pago está ${nombreDeEstadoDePago(estado)}: solo se aprueba un pago pendiente.`);
}

export function evaluarAprobacion(d: DatosDeAprobacion): ReglaDePago<ResultadoDeAprobacion> {
  const { pago, aprobador, limites } = d;
  const pendiente = soloSeApruebaPendiente(pago.estado);
  if (!pendiente.ok) return pendiente;
  const tope = cabeEnElTopePorPago(pago.montoCentimos, pago.moneda, limites);
  if (!tope.ok) return tope;
  const cuenta = cuentaSirveParaPagar(d.cuenta, pago.proveedorId, pago.moneda);
  if (!cuenta.ok) return cuenta;
  if (pago.creadoPor === aprobador && !d.unSoloUsuario) {
    return rechazadaDePago('sin_permiso', 'No puedes aprobar un pago que programaste tú: lo aprueba otra persona. (En el modo de un solo usuario sí puedes.)');
  }
  if (pago.aprobadores.includes(aprobador)) return rechazadaDePago('conflicto', 'Ya aprobaste este pago: falta la aprobación de otra persona.');
  const necesarias = aprobacionesNecesarias(pago.montoCentimos, limites, d.unSoloUsuario);
  const aprobadores = [...pago.aprobadores, aprobador];
  if (aprobadores.length < necesarias) return { ok: true, aprobadores, estado: 'pendiente', necesarias, faltan: necesarias - aprobadores.length };
  // La ronda se completa: ahora sí cuenta contra el tope del día.
  const dia = cabeEnElTopePorDia(pago.montoCentimos, d.comprometidoDelDiaCentimos, pago.moneda, limites);
  if (!dia.ok) return dia;
  return { ok: true, aprobadores, estado: 'aprobado', necesarias, faltan: 0 };
}
