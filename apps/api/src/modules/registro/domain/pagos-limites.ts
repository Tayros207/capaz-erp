import { formatearSoles, LIMITES_INICIALES_DE_PAGO, MAXIMO_DE_LIMITE_DE_PAGO_CENTIMOS, type MonedaDePago } from '@capaz/shared';
import { exigirCentimos, rechazadaDePago, type ReglaDePago } from './regla.js';

// Límites de los pagos a proveedores (D7, D8): máximo por pago, máximo por día y desde qué monto se pide una segunda
// aprobación, por moneda. Puro: la base solo guarda los valores. Todo en céntimos enteros.

export type LimitesDePago = {
  maxPorPagoCentimos: number;
  maxPorDiaCentimos: number;
  segundaAprobacionDesdeCentimos: number;
};

/** Los valores de una empresa nueva, iguales en soles y en dólares. */
export const limitesIniciales = (): LimitesDePago => ({ ...LIMITES_INICIALES_DE_PAGO });

/** `S/ 1,000.00` o `US$ 1,000.00`. */
export function formatearMonto(moneda: MonedaDePago, centimos: number): string {
  const soles = formatearSoles(centimos);
  return moneda === 'USD' ? soles.replace('S/ ', 'US$ ') : soles;
}

const ENTERO = (n: number): boolean => Number.isSafeInteger(n) && n >= 1 && n <= MAXIMO_DE_LIMITE_DE_PAGO_CENTIMOS;

/** Los tres límites son enteros positivos y el máximo por día no es menor que el máximo por pago. */
export function validarLimites(l: LimitesDePago): ReglaDePago {
  if (![l.maxPorPagoCentimos, l.maxPorDiaCentimos, l.segundaAprobacionDesdeCentimos].every(ENTERO)) {
    return rechazadaDePago('argumentos_invalidos', 'Los límites deben ser montos enteros de céntimos, mayores que cero.');
  }
  if (l.maxPorDiaCentimos < l.maxPorPagoCentimos) {
    return rechazadaDePago('argumentos_invalidos', 'El máximo por día no puede ser menor que el máximo por pago.');
  }
  return { ok: true };
}

/** Desde ese monto (inclusive) hacen falta dos aprobadores distintos. */
export function necesitaSegundaAprobacion(montoCentimos: number, l: LimitesDePago): boolean {
  exigirCentimos(montoCentimos, 'monto');
  return montoCentimos >= l.segundaAprobacionDesdeCentimos;
}

/** El tope por pago se cumple siempre, también en el modo de un solo usuario. */
export function cabeEnElTopePorPago(montoCentimos: number, moneda: MonedaDePago, l: LimitesDePago): ReglaDePago {
  exigirCentimos(montoCentimos, 'monto');
  if (montoCentimos > l.maxPorPagoCentimos) {
    return rechazadaDePago('conflicto', `El pago (${formatearMonto(moneda, montoCentimos)}) supera el máximo por pago (${formatearMonto(moneda, l.maxPorPagoCentimos)}).`);
  }
  return { ok: true };
}

/**
 * El tope por día se cumple siempre. `comprometidoDelDiaCentimos`: lo ya aprobado, en lote o pagado ese día, sin contar
 * este pago.
 */
export function cabeEnElTopePorDia(montoCentimos: number, comprometidoDelDiaCentimos: number, moneda: MonedaDePago, l: LimitesDePago): ReglaDePago {
  exigirCentimos(montoCentimos, 'monto');
  exigirCentimos(comprometidoDelDiaCentimos, 'comprometido del día');
  const total = comprometidoDelDiaCentimos + montoCentimos;
  if (total > l.maxPorDiaCentimos) {
    const libre = Math.max(l.maxPorDiaCentimos - comprometidoDelDiaCentimos, 0);
    return rechazadaDePago('conflicto', `Con este pago el día sumaría ${formatearMonto(moneda, total)} y el máximo por día es ${formatearMonto(moneda, l.maxPorDiaCentimos)} (queda libre ${formatearMonto(moneda, libre)}).`);
  }
  return { ok: true };
}
