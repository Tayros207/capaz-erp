import { masDias, nombreDelDia } from './logica.ts';

// La semana del tablero de trabajo: de lunes a sábado, y el domingo solo si hay algo. Los días son `AAAA-MM-DD` de la empresa;
// «hoy» lo trae el servidor (`apuntes_listar`), nunca el reloj del navegador. Lógica pura.

const NOMBRES_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** 0 = lunes … 6 = domingo. */
export const posicionEnSemana = (dia: string): number => (new Date(`${dia}T00:00:00Z`).getUTCDay() + 6) % 7;

export const lunesDe = (dia: string): string => masDias(dia, -posicionEnSemana(dia));

/** Los siete días de la semana que empieza ese lunes. */
export const diasDeLaSemana = (lunes: string): string[] => Array.from({ length: 7 }, (_, i) => masDias(lunes, i));

/** Lunes a sábado; con `conDomingo`, también el domingo. */
export const diasVisibles = (lunes: string, conDomingo: boolean): string[] => diasDeLaSemana(lunes).slice(0, conDomingo ? 7 : 6);

/** «Lun 14», o «Hoy 14» si es hoy. */
export const nombreCortoDeDia = (dia: string, hoy: string): string => `${dia === hoy ? 'Hoy' : NOMBRES_CORTOS[posicionEnSemana(dia)]} ${Number(dia.slice(8))}`;

/** «14 al 20 de diciembre» o «28 de diciembre al 3 de enero» si cruza de mes. */
export function rotuloDeSemana(lunes: string): string {
  const domingo = masDias(lunes, 6);
  const [dI, mI, dF, mF] = [Number(lunes.slice(8)), Number(lunes.slice(5, 7)), Number(domingo.slice(8)), Number(domingo.slice(5, 7))];
  return mI === mF ? `${dI} al ${dF} de ${MESES[mF - 1]}` : `${dI} de ${MESES[mI - 1]} al ${dF} de ${MESES[mF - 1]}`;
}

export type DestinoDeDia = { dia: string | null; etiqueta: string };

/** A qué días se puede llevar una tarjeta desde el menú «Mover a…»: los de la semana a la vista, mañana si no está y «Sin fecha». */
export function destinosDeDia(dias: readonly string[], hoy: string, actual: string | null): DestinoDeDia[] {
  const manana = masDias(hoy, 1);
  const lista = dias.includes(manana) || dias.includes(hoy) ? [...dias] : [hoy, manana, ...dias];
  const unicos = [...new Set(lista)].sort();
  return [...unicos.map((dia) => ({ dia, etiqueta: dia === hoy ? 'Hoy' : dia === manana ? 'Mañana' : nombreDelDia(dia) })), { dia: null, etiqueta: 'Sin fecha' }].filter((d) => d.dia !== actual);
}
