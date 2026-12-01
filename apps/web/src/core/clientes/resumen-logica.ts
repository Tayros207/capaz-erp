import { formatearSoles, type DeudaDto } from '@capaz/shared';

// Lo que hay que saber de un cliente de un vistazo. Lógica pura.

type Deuda = Pick<DeudaDto, 'id' | 'saldoCentimos' | 'vencida' | 'venceEn' | 'fecha'>;

export type Cuenta = { debeCentimos: number; vencidoCentimos: number; /** La que conviene cobrar primero. */ primera: string | null; cuantas: number };

export function cuentaDe(deudas: readonly Deuda[]): Cuenta {
  const abiertas = deudas.filter((d) => d.saldoCentimos > 0);
  // Primero la vencida más antigua; sin vencidas, la que vence antes (sin fecha, por la de creación).
  const orden = [...abiertas].sort((a, b) => Number(b.vencida) - Number(a.vencida) || (a.venceEn ?? a.fecha).localeCompare(b.venceEn ?? b.fecha));
  return {
    debeCentimos: abiertas.reduce((s, d) => s + d.saldoCentimos, 0),
    vencidoCentimos: abiertas.filter((d) => d.vencida).reduce((s, d) => s + d.saldoCentimos, 0),
    primera: orden[0]?.id ?? null,
    cuantas: abiertas.length,
  };
}

export const mensajeDeSaldo = (nombre: string, c: Cuenta): string =>
  c.debeCentimos === 0
    ? `Hola ${nombre}, `
    : `Hola ${nombre}, te recordamos que tienes un saldo pendiente de ${formatearSoles(c.debeCentimos)}${c.vencidoCentimos > 0 ? ` (${formatearSoles(c.vencidoCentimos)} ya vencido)` : ''}. ¿Cuándo podrías cancelarlo? ¡Gracias!`;
