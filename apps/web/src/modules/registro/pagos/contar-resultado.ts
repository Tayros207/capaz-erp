import type { PagoDto } from '@capaz/shared';
import { notificar } from '../../../shared/ui/notificar.ts';
import { interpretarResultadoDeLote, type ResultadoDeLote } from './logica-aprobacion.ts';

/** La hoja que tiene abierta la bandeja (o el detalle de un pago). Solo una a la vez. */
export type HojaAbierta =
  | { tipo: 'editar' | 'anular'; pago: PagoDto }
  | { tipo: 'rechazar' | 'lote'; pagos: readonly PagoDto[] }
  | { tipo: 'omitidos'; lineas: readonly string[] }
  | null;

/** Dice el resultado de aprobar o rechazar en un aviso y devuelve la hoja con los omitidos, si hubo (cada uno con su razón). */
export function contarResultado(accion: 'aprobar' | 'rechazar', r: ResultadoDeLote): HojaAbierta {
  const i = interpretarResultadoDeLote(accion, r);
  notificar(i.mensaje, i.tono);
  return i.lineasDeOmitidos.length > 0 ? { tipo: 'omitidos', lineas: i.lineasDeOmitidos } : null;
}
