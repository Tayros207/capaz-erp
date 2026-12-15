import { formatearSoles } from '@capaz/shared';
import { estadoDeDeuda, type EstadoDeDeuda } from './deuda.js';
import { exigirCentimos, rechazadaDePago, type ReglaDePago } from './regla.js';

// ReglaDePago 1 de la §5: el monto de un pago no supera el saldo de la deuda menos lo ya comprometido en otros pagos vivos de ella.

export type DeudaParaPagar = { estado: EstadoDeDeuda; tipo: string; totalCentimos: number; abonadoCentimos: number };

/** Lo que aún se puede programar de la deuda: saldo menos lo comprometido en otros pagos pendientes, aprobados o en lote. Nunca negativo. */
export function disponibleParaProgramar(totalCentimos: number, abonadoCentimos: number, comprometidoEnOtrosCentimos: number): number {
  estadoDeDeuda(totalCentimos, abonadoCentimos);
  exigirCentimos(comprometidoEnOtrosCentimos, 'comprometido');
  return Math.max(totalCentimos - abonadoCentimos - comprometidoEnOtrosCentimos, 0);
}

/** La deuda debe ser por pagar y estar abierta. */
export function deudaSePuedePagar(deuda: Pick<DeudaParaPagar, 'estado' | 'tipo'>): ReglaDePago {
  if (deuda.tipo !== 'por_pagar') return rechazadaDePago('argumentos_invalidos', 'Solo una deuda por pagar admite pagos a proveedores.');
  if (deuda.estado === 'anulada') return rechazadaDePago('conflicto', 'Esa deuda está anulada.');
  if (deuda.estado === 'pagada') return rechazadaDePago('conflicto', 'Esa deuda ya está pagada.');
  return { ok: true };
}

export function cabeEnElSaldo(montoCentimos: number, deuda: DeudaParaPagar, comprometidoEnOtrosCentimos: number): ReglaDePago {
  exigirCentimos(montoCentimos, 'monto');
  if (montoCentimos <= 0) return rechazadaDePago('argumentos_invalidos', 'El monto debe ser mayor que cero.');
  const disponible = disponibleParaProgramar(deuda.totalCentimos, deuda.abonadoCentimos, comprometidoEnOtrosCentimos);
  if (montoCentimos > disponible) {
    const resto = comprometidoEnOtrosCentimos > 0 ? ` (lo demás ya está en otros pagos por ${formatearSoles(comprometidoEnOtrosCentimos)})` : '';
    return rechazadaDePago('conflicto', `El pago (${formatearSoles(montoCentimos)}) supera lo que queda por pagar de la deuda (${formatearSoles(disponible)})${resto}.`);
  }
  return { ok: true };
}
