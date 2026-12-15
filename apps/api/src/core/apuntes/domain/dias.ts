// Días de los apuntes (`AAAA-MM-DD`, en la zona de la empresa). «Hoy» lo da `hoyDeLaEmpresa`; aquí solo se comparan.

export type MomentoDeUnDia = 'atrasado' | 'hoy' | 'futuro' | 'sin_fecha';

/** Cómo está un día respecto de hoy. Una fecha del mismo día cuenta como hoy hasta las 23:59 locales: el día cambia a medianoche local. */
export function momentoDelDia(dia: string | null, hoy: string): MomentoDeUnDia {
  if (dia === null) return 'sin_fecha';
  if (dia < hoy) return 'atrasado';
  return dia === hoy ? 'hoy' : 'futuro';
}

/** Atrasado: con fecha anterior a hoy y sin hacer. Lo hecho no se atrasa; lo que no tiene fecha tampoco. */
export const estaAtrasado = (dia: string | null, hecho: boolean, hoy: string): boolean => !hecho && momentoDelDia(dia, hoy) === 'atrasado';

/** El día siguiente (calendario, sin zona: los días son fechas sin hora). */
export function diaSiguiente(dia: string): string {
  const d = new Date(`${dia}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
