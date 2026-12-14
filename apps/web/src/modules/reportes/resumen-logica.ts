import type { Yo } from '@capaz/shared';
import { accesoA } from '../../shared/sesion/acceso.ts';
import { puede } from '../../shared/sesion/sesion.ts';

// Qué partes del resumen ve cada persona y cómo se ordenan las categorías. Sin React ni red.

/** El resumen de un módulo es de toda la empresa: con acceso solo a «lo propio» el servidor lo niega, así que no se pide. */
function veElModulo(yo: Yo | null | undefined, modulo: string, permiso: string): boolean {
  return !!yo && accesoA(yo, modulo)?.alcance === 'todos' && puede(yo, permiso);
}

export const veDinero = (yo: Yo | null | undefined) => veElModulo(yo, 'registro', 'registro:reportes');
export const vePedidos = (yo: Yo | null | undefined) => veElModulo(yo, 'ordenes', 'ordenes:ver');

export type Parte = { nombre: string; totalCentimos: number; /** De 0 a 100, respecto de la más grande: el largo de la barra. */ largo: number };

const CATEGORIAS_A_LA_VISTA = 5;

/** Las categorías más grandes de un tipo, de mayor a menor; el resto se suma en «Otras». */
export function partesPorCategoria(categorias: ReadonlyArray<{ nombre: string; tipo: string; totalCentimos: number }>, tipo: 'ingreso' | 'egreso'): Parte[] {
  const delTipo = categorias.filter((c) => c.tipo === tipo && c.totalCentimos > 0).sort((a, b) => b.totalCentimos - a.totalCentimos);
  const sobran = delTipo.slice(CATEGORIAS_A_LA_VISTA);
  // Si solo sobra una, se muestra con su nombre: «Otras» de una sola no dice nada.
  const vistas = sobran.length > 1
    ? [...delTipo.slice(0, CATEGORIAS_A_LA_VISTA), { nombre: 'Otras', totalCentimos: sobran.reduce((s, c) => s + c.totalCentimos, 0) }]
    : delTipo;
  const mayor = Math.max(1, ...vistas.map((c) => c.totalCentimos));
  return vistas.map((c) => ({ nombre: c.nombre, totalCentimos: c.totalCentimos, largo: Math.round((c.totalCentimos * 100) / mayor) }));
}
