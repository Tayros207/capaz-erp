import { formatearSoles, type SituacionDeFilaDePago, type TarjetaDePendiente } from '@capaz/shared';
import { sumarDias } from './periodo-de-pago.js';

// La tarjeta «toca pagar al personal» de Mi día, pura. Una sola tarjeta con el total (sin nombres): avisa cuando hay
// pagos atrasados o cuando el período termina hoy o mañana; el resto del tiempo no molesta.

export type FilaPorPagar = { situacion: SituacionDeFilaDePago; periodoHasta: string | null; porPagarCentimos: number };

const personas = (n: number): string => (n === 1 ? '1 persona' : `${n} personas`);

export function tarjetaDePagos(filas: readonly FilaPorPagar[], hoy: string): TarjetaDePendiente | null {
  const manana = sumarDias(hoy, 1);
  const atrasadas = filas.filter((f) => f.situacion === 'atrasado');
  const cercanas = filas.filter((f) => f.situacion === 'por_pagar' && f.periodoHasta !== null && f.periodoHasta <= manana);
  const todas = [...atrasadas, ...cercanas];
  if (todas.length === 0) return null;
  const urgencia = atrasadas.length > 0 ? 'atrasado' : cercanas.some((f) => f.periodoHasta === hoy) ? 'hoy' : 'manana';
  const total = todas.reduce((s, f) => s + f.porPagarCentimos, 0);
  const fechas = todas.flatMap((f) => (f.periodoHasta ? [f.periodoHasta] : [])).sort((a, b) => a.localeCompare(b));
  const detalle = atrasadas.length > 0 ? `${personas(todas.length)} por pagar · ${atrasadas.length} con el pago atrasado` : `${personas(todas.length)} por pagar · ${formatearSoles(total)}`;
  return {
    clave: 'personal:pagos',
    grupo: 'pago_personal',
    urgencia,
    titulo: 'Toca pagar al personal',
    detalle,
    fecha: fechas[0] ?? null,
    montoCentimos: total,
    cliente: null,
    entidad: { tipo: 'pagos_personal', id: 'por-pagar', codigo: 'Pagos' },
    acciones: [],
    mensaje: null,
    cobro: null,
  };
}
