import { diasEntreDias } from '../contratos/mi-dia.js';
import { formatearSoles } from '../dinero.js';
import type { Confianza } from '../contratos/registro-analisis-tributos.js';
import { rangoDelMes } from './registros.js';

// Cuánto se vendería hasta el cierre del mes. Es una cuenta simple y explicable, no un pronóstico estadístico:
//
//   d = días transcurridos (hoy incluido) · D = días del mes · F = D − d · V = vendido hasta hoy, sin IGV
//   h = venta diaria promedio de los meses anteriores que tienen ventas (hasta tres)
//   ritmo = (d/D) × (V/d) + (1 − d/D) × h        ← mientras más avanza el mes, más pesa el ritmo actual
//   cierre = V + F × ritmo
//
// Sin meses anteriores, el ritmo es V/d. El último día F = 0 y el cierre es lo vendido. Los días son de calendario.
// Las compras no siguen un ritmo diario (el papel de todo el mes puede entrar en un día): a lo anotado solo se le suma el promedio
// diario de los meses anteriores por los días que faltan; sin meses anteriores no se supone ninguna compra más.

/** Con menos días que estos y sin meses anteriores, un solo pedido movería toda la proyección: no se da. */
export const DIAS_MINIMOS_SIN_HISTORIA = 3;
export const MESES_DE_REFERENCIA = 3;

export type MesDeReferencia = {
  mes: string;
  /** Lo vendido, sin IGV, con y sin comprobante. */
  vendidoCentimos: number;
  /** El IGV de sus compras que da crédito; `null` si no anotó ninguna compra. */
  igvDeComprasCentimos: number | null;
};

export type EntradaDeProyeccion = {
  mes: string;
  hoy: string;
  vendidoCentimos: number;
  igvDeLoVendidoCentimos: number;
  /** Los meses inmediatamente anteriores, en cualquier orden. */
  anteriores: readonly MesDeReferencia[];
};

export type Proyeccion = {
  diasDelMes: number;
  transcurridos: number;
  faltan: number;
  /** Lo que se vendería en los días que faltan, sin IGV, y su IGV en la misma proporción que lo ya vendido. */
  porVenderCentimos: number;
  igvPorVenderCentimos: number;
  /** El IGV con crédito de las compras que faltarían. */
  igvPorComprarCentimos: number;
  /** Con qué meses se comparó, del más antiguo al más nuevo. */
  mesesDeVentas: string[];
  mesesDeCompras: string[];
  /** La venta diaria promedio de esos meses; `null` sin ninguno. */
  ventaDiariaAnteriorCentimos: number | null;
};

const diasDe = (mes: string): number => Number(rangoDelMes(mes).hasta.slice(8));
export const mesesAntes = (mes: string, n: number): string => {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(a, m - 1 - n, 1)).toISOString().slice(0, 7);
};
const suma = (ns: readonly number[]): number => ns.reduce((s, n) => s + n, 0);

export function proyectarCierre(e: EntradaDeProyeccion): { ok: true; proyeccion: Proyeccion } | { ok: false; motivo: string } {
  const enCurso = e.hoy.slice(0, 7);
  if (e.mes < enCurso) return { ok: false, motivo: 'El mes ya cerró: no hay nada que proyectar.' };
  if (e.mes > enCurso) return { ok: false, motivo: 'El mes todavía no empieza.' };
  if (e.vendidoCentimos <= 0) return { ok: false, motivo: 'Todavía no hay ventas ni pedidos este mes: no hay de dónde proyectar.' };
  const D = diasDe(e.mes);
  const d = diasEntreDias(`${e.mes}-01`, e.hoy) + 1;
  const F = D - d;
  const cercanos = e.anteriores.filter((m) => m.mes < e.mes && m.mes >= mesesAntes(e.mes, MESES_DE_REFERENCIA)).toSorted((a, b) => a.mes.localeCompare(b.mes));
  const deVentas = cercanos.filter((m) => m.vendidoCentimos > 0);
  const deCompras = cercanos.filter((m) => m.igvDeComprasCentimos !== null);
  if (deVentas.length === 0 && d < DIAS_MINIMOS_SIN_HISTORIA) return { ok: false, motivo: `Es muy pronto: van ${d} ${d === 1 ? 'día' : 'días'} del mes y no hay meses anteriores con qué comparar. Vuelve desde el día ${DIAS_MINIMOS_SIN_HISTORIA}.` };
  const diaria = deVentas.length > 0 ? suma(deVentas.map((m) => m.vendidoCentimos)) / suma(deVentas.map((m) => diasDe(m.mes))) : e.vendidoCentimos / d;
  const porVender = Math.round((F * (e.vendidoCentimos + F * diaria)) / D);
  const compraDiaria = deCompras.length > 0 ? Math.max(0, suma(deCompras.map((m) => m.igvDeComprasCentimos ?? 0))) / suma(deCompras.map((m) => diasDe(m.mes))) : 0;
  return {
    ok: true,
    proyeccion: {
      diasDelMes: D,
      transcurridos: d,
      faltan: F,
      porVenderCentimos: porVender,
      igvPorVenderCentimos: Math.round((porVender * Math.max(0, e.igvDeLoVendidoCentimos)) / e.vendidoCentimos),
      igvPorComprarCentimos: Math.round(F * compraDiaria),
      mesesDeVentas: deVentas.map((m) => m.mes),
      mesesDeCompras: deCompras.map((m) => m.mes),
      ventaDiariaAnteriorCentimos: deVentas.length > 0 ? Math.round(diaria) : null,
    },
  };
}

const NIVELES: readonly Confianza[] = ['baja', 'media', 'alta'];
/** Un escalón menos si hay algo que puede torcer la cifra. */
export const conReparos = (nivel: Confianza, reparos: number): Confianza => (reparos > 0 ? (NIVELES[Math.max(0, NIVELES.indexOf(nivel) - 1)] as Confianza) : nivel);

/** Cuánto fiarse: por los días que ya pasaron y los meses con que se comparó. Es un criterio, no una probabilidad. */
export function confianzaDeProyeccion(p: Pick<Proyeccion, 'diasDelMes' | 'transcurridos' | 'mesesDeVentas'>): Confianza {
  const mitad = p.transcurridos * 2 >= p.diasDelMes;
  const meses = p.mesesDeVentas.length;
  if (mitad && meses >= 2) return 'alta';
  return mitad || (meses >= 1 && p.transcurridos >= 7) ? 'media' : 'baja';
}

const meses = (n: number) => `${n} ${n === 1 ? 'mes anterior' : 'meses anteriores'}`;

/** De qué sale la proyección, en palabras. */
export function baseDeLaProyeccion(p: Proyeccion, vendidoCentimos: number): string[] {
  const dias = `${p.transcurridos} de ${p.diasDelMes} días`;
  if (p.faltan === 0) return [`Hoy cierra el mes: es lo vendido en ${p.diasDelMes} días (${formatearSoles(vendidoCentimos)} sin IGV).`];
  return [
    `Van ${dias} y ${formatearSoles(vendidoCentimos)} vendidos sin IGV, con y sin comprobante.`,
    p.mesesDeVentas.length > 0
      ? `Por los ${p.faltan} días que faltan se suman ${formatearSoles(p.porVenderCentimos)}: tu ritmo de este mes mezclado con el de ${meses(p.mesesDeVentas.length)}.`
      : `Por los ${p.faltan} días que faltan se suman ${formatearSoles(p.porVenderCentimos)}: tu ritmo de este mes, porque no hay meses anteriores con qué comparar.`,
    p.mesesDeCompras.length > 0
      ? `Compras: lo anotado más el promedio diario de ${meses(p.mesesDeCompras.length)} (${formatearSoles(p.igvPorComprarCentimos)} de IGV).`
      : 'Compras: solo las ya anotadas. Si compras más con factura, pagarías menos.',
  ];
}
