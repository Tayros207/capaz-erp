import type { DeudaDto, MovimientoDto } from '@capaz/shared';

// Los cortes del mes para el Excel detallado: por grupo, por contacto, por cuenta y por día. Lógica pura.

/** Mover plata entre cuentas propias no es ingreso ni gasto. */
export const sinTransferencias = (l: readonly MovimientoDto[]): MovimientoDto[] => l.filter((m) => m.transferenciaId === null);

export const sumarMontos = (l: readonly MovimientoDto[]): number => l.reduce((s, m) => s + m.montoCentimos, 0);
export const sumarSaldos = (l: readonly DeudaDto[]): number => l.reduce((s, d) => s + d.saldoCentimos, 0);

/** Parte de un total, en milésimas (1000 = 100 %). `null` si no hay total. */
export const parteDe = (centimos: number, total: number): number | null => (total > 0 ? Math.round((centimos * 1000) / total) : null);

export function juntar<T>(lista: readonly T[], clave: (x: T) => string): T[][] {
  const grupos = new Map<string, T[]>();
  for (const x of lista) {
    const k = clave(x);
    const g = grupos.get(k);
    if (g) g.push(x);
    else grupos.set(k, [x]);
  }
  return [...grupos.values()];
}

export type Corte = { nombre: string; veces: number; centimos: number };

/** Cuántos y cuánto por grupo, de mayor a menor. Se agrupa por `clave` y se muestra `nombre`. */
function cortar<T>(lista: readonly T[], clave: (x: T) => string, nombre: (x: T) => string, monto: (x: T) => number): Corte[] {
  return juntar(lista, clave)
    .map((g) => ({ nombre: nombre(g[0]!), veces: g.length, centimos: g.reduce((s, x) => s + monto(x), 0) }))
    .sort((a, b) => b.centimos - a.centimos || a.nombre.localeCompare(b.nombre));
}

export const cortarMovimientos = (l: readonly MovimientoDto[], nombre: (m: MovimientoDto) => string): Corte[] => cortar(l, nombre, nombre, (m) => m.montoCentimos);

export const sinContacto = (tipo: DeudaDto['tipo']): string => (tipo === 'por_cobrar' ? 'Sin cliente anotado' : 'Sin proveedor anotado');

/** Por contacto: se agrupa por su id, no por el nombre (dos contactos pueden llamarse igual). */
export const movimientosPorContacto = (l: readonly MovimientoDto[], tipo: DeudaDto['tipo']): Corte[] =>
  cortar(l, (m) => m.contactoId ?? '', (m) => m.contactoNombre ?? sinContacto(tipo), (m) => m.montoCentimos);

export const deudasPorContacto = (l: readonly DeudaDto[]): Corte[] => cortar(l, (d) => d.contactoId, (d) => d.contactoNombre, (d) => d.saldoCentimos);

/** Días pasados desde el vencimiento de una deuda vencida; `null` si no lo está. */
export function diasDeAtraso(d: Pick<DeudaDto, 'vencida' | 'venceEn'>, hoy: string): number | null {
  if (!d.vencida || !d.venceEn) return null;
  return Math.max(0, Math.round((Date.parse(hoy) - Date.parse(d.venceEn)) / 86_400_000));
}
