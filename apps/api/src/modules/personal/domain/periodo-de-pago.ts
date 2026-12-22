import type { PeriodoDePago } from '@capaz/shared';

// Períodos de pago, puros: días `AAAA-MM-DD` sin zona. Semana de lunes a domingo; quincena del 1 al 15 y del 16 a fin de
// mes; mes calendario. Es una convención del sistema para ordenar los pagos, no una regla laboral.

export type Periodo = { desde: string; hasta: string };

const MS_POR_DIA = 86_400_000;
const aFecha = (dia: string): Date => new Date(`${dia}T00:00:00Z`);
const aDia = (f: Date): string => f.toISOString().slice(0, 10);

export const sumarDias = (dia: string, dias: number): string => aDia(new Date(aFecha(dia).getTime() + dias * MS_POR_DIA));

/** Último día del mes de ese día (28 a 31). */
export function finDeMes(dia: string): string {
  const f = aFecha(dia);
  return aDia(new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0)));
}

/** El período de ese tipo que contiene al día. */
export function periodoQueContiene(tipo: PeriodoDePago, dia: string): Periodo {
  if (tipo === 'semanal') {
    // getUTCDay: domingo 0 … sábado 6. Lunes es el primer día.
    const desdeLunes = (aFecha(dia).getUTCDay() + 6) % 7;
    const desde = sumarDias(dia, -desdeLunes);
    return { desde, hasta: sumarDias(desde, 6) };
  }
  const mes = dia.slice(0, 8);
  if (tipo === 'mensual') return { desde: `${mes}01`, hasta: finDeMes(dia) };
  return Number(dia.slice(8, 10)) <= 15 ? { desde: `${mes}01`, hasta: `${mes}15` } : { desde: `${mes}16`, hasta: finDeMes(dia) };
}

export type Cobertura = {
  /** Hasta qué día está pagada la persona SIN HUECOS; `null` si aún no se le pagó nada desde que se lleva su cuenta. */
  pagadoHasta: string | null;
  /** Si después de ese día quedó un hueco: dónde empieza el siguiente período ya pagado. */
  siguientePagadoDesde: string | null;
};

/**
 * Hasta dónde llegan los pagos de una persona sin dejar huecos. Con el último día pagado no basta: si se anula un pago
 * que no era el último, ese período quedaría olvidado detrás de los que sí se pagaron. Aquí vuelve a tocar.
 * `pagados`: sus períodos pagados que terminan desde `ventanaDesde`. Se cuenta desde el día en que se empezó a llevar
 * su cuenta, o desde su primer pago leído si este empieza antes (un pago de días anteriores al acuerdo) o si la cuenta
 * empezó antes de la ventana (no se revisan huecos más viejos que ella: lo anterior se da por pagado).
 */
export function coberturaDePagos(e: { controlDesde: string; ventanaDesde: string; pagados: readonly Periodo[]; ultimoPagadoHasta: string | null }): Cobertura {
  const enOrden = [...e.pagados].sort((a, b) => a.desde.localeCompare(b.desde) || a.hasta.localeCompare(b.hasta));
  const primero = enOrden[0];
  if (!primero) return { pagadoHasta: e.ultimoPagadoHasta, siguientePagadoDesde: null };
  const inicio = e.controlDesde >= e.ventanaDesde && e.controlDesde < primero.desde ? e.controlDesde : primero.desde;
  let cursor = inicio;
  for (const p of enOrden) {
    if (p.desde > cursor) return { pagadoHasta: cursor > inicio ? sumarDias(cursor, -1) : null, siguientePagadoDesde: p.desde };
    if (p.hasta >= cursor) cursor = sumarDias(p.hasta, 1);
  }
  return { pagadoHasta: cursor > inicio ? sumarDias(cursor, -1) : null, siguientePagadoDesde: null };
}

/** `recortado`: el período no es uno entero de ese tipo (empieza tarde o termina antes): lo que toca no es el monto del acuerdo. */
export type PeriodoPorPagar = { periodo: Periodo; alDia: boolean; atrasado: boolean; recortado: boolean };

/**
 * El período que toca pagar: el que sigue a lo ya pagado sin huecos (o, si nunca se pagó, el del día en que se fijó el
 * primer acuerdo). Nunca va más allá del período en curso: si lo que seguiría es futuro, la persona está al día.
 * Si lo pagado cortó un período a la mitad (un pago con otras fechas, o se cambió cada cuánto se le paga), el siguiente
 * empieza al día siguiente; y si más adelante ya hay un período pagado, termina la víspera. Así no se pisan, pero el
 * período queda `recortado` y nadie debe proponer por él el monto completo.
 */
export function periodoPorPagar(e: { tipo: PeriodoDePago; hoy: string; controlDesde: string; ultimoPagadoHasta: string | null; siguientePagadoDesde?: string | null }): PeriodoPorPagar {
  const actual = periodoQueContiene(e.tipo, e.hoy);
  const inicio = e.ultimoPagadoHasta ? sumarDias(e.ultimoPagadoHasta, 1) : e.controlDesde;
  if (inicio > actual.hasta) return { periodo: actual, alDia: true, atrasado: false, recortado: false };
  const candidato = periodoQueContiene(e.tipo, inicio);
  const desde = e.ultimoPagadoHasta && inicio > candidato.desde ? inicio : candidato.desde;
  const tope = e.siguientePagadoDesde ? sumarDias(e.siguientePagadoDesde, -1) : null;
  const hasta = tope !== null && tope < candidato.hasta ? tope : candidato.hasta;
  return { periodo: { desde, hasta }, alDia: false, atrasado: hasta < e.hoy, recortado: desde !== candidato.desde || hasta !== candidato.hasta };
}

/** ¿Dos períodos (extremos incluidos) se pisan? */
export const periodosSePisan = (a: Periodo, b: Periodo): boolean => a.desde <= b.hasta && b.desde <= a.hasta;

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** `8 al 14 dic`, `29 dic al 4 ene`: para los mensajes del servidor. */
export function textoDePeriodo(p: Periodo): string {
  const [, m1, d1] = p.desde.split('-').map(Number) as [number, number, number];
  const [, m2, d2] = p.hasta.split('-').map(Number) as [number, number, number];
  const fin = `${d2} ${MESES[m2 - 1]}`;
  if (p.desde === p.hasta) return fin;
  return m1 === m2 && p.desde.slice(0, 4) === p.hasta.slice(0, 4) ? `${d1} al ${fin}` : `${d1} ${MESES[m1 - 1]} al ${fin}`;
}

