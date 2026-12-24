import { NOMBRES_DE_COMPROBANTE, TIPOS_DE_COMPROBANTE, type TipoDeComprobante } from '@capaz/shared';
import type { FilaDeRegistro } from '../contador/declaracion/registros.ts';
import { totalesDelRegistro } from './filas.ts';

// Compras menos ventas del mes: en general y entre comprobantes del mismo tipo. Lógica pura.

export type Cruce = { compras: number; ventas: number; diferencia: number };
export type CrucePorTipo = Cruce & { tipo: TipoDeComprobante; nombre: string };
export type Comparacion = { general: Cruce; porTipo: CrucePorTipo[]; sinSumar: number };

/** Los dos tipos que se ven siempre, aunque el mes todavía no tenga ninguno. */
const SIEMPRE: readonly TipoDeComprobante[] = ['01', '03'];

function cruzar(compras: readonly FilaDeRegistro[], ventas: readonly FilaDeRegistro[]): Cruce {
  const c = totalesDelRegistro(compras).total;
  const v = totalesDelRegistro(ventas).total;
  return { compras: c, ventas: v, diferencia: c - v };
}

/** Recibe los mismos registros que suman las pestañas, para que las cifras coincidan. */
export function compararMes(compras: readonly FilaDeRegistro[], ventas: readonly FilaDeRegistro[]): Comparacion {
  const hay = new Set([...compras, ...ventas].filter((f) => !f.anulado && f.suma).map((f) => f.tipo));
  const porTipo = TIPOS_DE_COMPROBANTE.filter((t) => SIEMPRE.includes(t) || hay.has(t)).map((tipo) => ({
    tipo,
    nombre: NOMBRES_DE_COMPROBANTE[tipo],
    ...cruzar(compras.filter((f) => f.tipo === tipo), ventas.filter((f) => f.tipo === tipo)),
  }));
  return { general: cruzar(compras, ventas), porTipo, sinSumar: totalesDelRegistro(compras).sinSumar + totalesDelRegistro(ventas).sinSumar };
}
