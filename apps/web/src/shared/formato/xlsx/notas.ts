import { formatearFecha } from '../fechas.ts';

/** Las líneas bajo el título de cada hoja: de qué empresa es, qué cubre y cuándo se descargó. */
export const notasDeHoja = (empresa: string, cubre: string, ahora: Date = new Date()): string[] => [empresa, `${cubre} · Descargado el ${formatearFecha(ahora)}`].filter((n) => n.trim() !== '');
