import { rangoDelMes } from '../contador/logica.ts';
import { diaEnZona } from '../logica.ts';

// Fechas de la pantalla de comprobantes. Lógica pura.

/** El mes de hoy en la zona de la empresa, `AAAA-MM`. */
export const mesDeHoy = (): string => diaEnZona(new Date()).slice(0, 7);

/** El día con que se abre una fila: hoy si el mes abierto es el actual; si es uno pasado, su último día. */
export function diaDeAnotar(mes: string, hoy: string = diaEnZona(new Date())): string {
  return hoy.startsWith(mes) ? hoy : rangoDelMes(mes).hasta;
}

export const mesValido = (mes: string): boolean => /^\d{4}-(0[1-9]|1[0-2])$/.test(mes);
