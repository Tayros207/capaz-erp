import type { MovimientoDto } from '@capaz/shared';
import { ETIQUETA_DE_MEDIO } from '../logica.ts';

// El mes para el contador: el dinero que entró y salió (no las ventas facturadas) y lo que quedó por cobrar y pagar.

export type Parte = { nombre: string; centimos: number };
export type Resumen = { ingresosCentimos: number; egresosCentimos: number; resultadoCentimos: number; ingresos: Parte[]; egresos: Parte[]; medios: Parte[] };

export function rangoDelMes(mes: string): { desde: string; hasta: string } {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  return { desde: `${mes}-01`, hasta: new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10) };
}

/** El primer día del mes que queda `n` meses antes del mes de un día `AAAA-MM-DD`. */
export function primerDiaMesesAntes(dia: string, n: number): string {
  const [a, m] = dia.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(a, m - 1 - n, 1)).toISOString().slice(0, 10);
}

/** Mover plata entre cuentas propias no es ingreso ni gasto. */
const reales = (movimientos: readonly MovimientoDto[]) => movimientos.filter((m) => m.transferenciaId === null);

function sumar(movimientos: readonly MovimientoDto[], nombre: (m: MovimientoDto) => string): Parte[] {
  const total = new Map<string, number>();
  for (const m of movimientos) total.set(nombre(m), (total.get(nombre(m)) ?? 0) + m.montoCentimos);
  return [...total].map(([n, centimos]) => ({ nombre: n, centimos })).sort((a, b) => b.centimos - a.centimos);
}

export function resumirMes(movimientos: readonly MovimientoDto[]): Resumen {
  const todos = reales(movimientos);
  const entran = todos.filter((m) => m.tipo === 'ingreso');
  const salen = todos.filter((m) => m.tipo === 'egreso');
  const total = (l: readonly MovimientoDto[]) => l.reduce((s, m) => s + m.montoCentimos, 0);
  const categoria = (m: MovimientoDto) => m.categoriaNombre ?? 'Sin categoría';
  return {
    ingresosCentimos: total(entran), egresosCentimos: total(salen), resultadoCentimos: total(entran) - total(salen),
    ingresos: sumar(entran, categoria), egresos: sumar(salen, categoria), medios: sumar(entran, (m) => ETIQUETA_DE_MEDIO[m.medioDePago]),
  };
}
