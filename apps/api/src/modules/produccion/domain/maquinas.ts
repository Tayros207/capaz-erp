// Cuándo le toca mantenimiento a una máquina: puro. Se cuenta desde la fecha más reciente entre la base («¿cuándo fue el
// último?») y el último preventivo anotado: pasar historial viejo en papel no la vuelve atrasada. Una reparación no
// reinicia el plan: arreglar una avería no es haber hecho el mantenimiento.
import { diasEntreDias, sumarDias, type SituacionDeMantenimiento } from '@capaz/shared';

export const DIAS_DE_AVISO = 7;

export type Plan = { proximo: string | null; situacion: SituacionDeMantenimiento; diasParaElProximo: number | null };

export function planDe(m: { cadaDias: number | null; desdeEl: string; ultimoPreventivo: string | null }, hoy: string): Plan {
  if (m.cadaDias === null) return { proximo: null, situacion: 'sin_plan', diasParaElProximo: null };
  const ultimo = m.ultimoPreventivo && m.ultimoPreventivo > m.desdeEl ? m.ultimoPreventivo : m.desdeEl;
  const proximo = sumarDias(ultimo, m.cadaDias);
  const dias = diasEntreDias(hoy, proximo);
  const situacion = dias < 0 ? 'vencido' : dias <= DIAS_DE_AVISO ? 'pronto' : 'al_dia';
  return { proximo, situacion, diasParaElProximo: dias };
}
