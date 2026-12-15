// Fechas del resumen de pagos. Puro: los días son `AAAA-MM-DD` del día de la empresa.

const aFecha = (dia: string): Date => new Date(`${dia}T12:00:00Z`);

/** El lunes de la semana de ese día (la semana va de lunes a domingo). */
export function inicioDeSemana(dia: string): string {
  const f = aFecha(dia);
  const desdeElLunes = (f.getUTCDay() + 6) % 7;
  f.setUTCDate(f.getUTCDate() - desdeElLunes);
  return f.toISOString().slice(0, 10);
}

/** El primer día del mes de ese día. */
export const inicioDeMes = (dia: string): string => `${dia.slice(0, 8)}01`;

/** El rango del gasto por categoría: lo indicado o, sin indicar, lo que va del mes hasta hoy. */
export function rangoDeGasto(hoy: string, desde?: string, hasta?: string): { desde: string; hasta: string } {
  return { desde: desde ?? inicioDeMes(hasta !== undefined && hasta < hoy ? hasta : hoy), hasta: hasta ?? hoy };
}
