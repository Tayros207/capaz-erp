// Ayudas del sembrador de ferretería. Todo pasa por la API con la sesión de la persona: no abre la base,
// así que sirve igual contra el servidor local o contra uno desplegado, y solo puede tocar SU empresa.
import { crearAzar, diasAtras, type Azar } from '../azar.ts';
import type { Sesion } from '../http.ts';

export type Ctx = {
  s: Sesion;
  az: Azar;
  modulos: Set<string>; // módulos en los que se puede escribir
  sucursales: any[];
  productos: any[];
  clientes: any[];
  proveedores: any[];
  casos: Map<string, { n: number; ejemplo: string }>;
  fallos: Map<string, number>;
  ajenos: Set<string>; // borradores que ya estaban en la bandeja al empezar: no se tocan
  log: (m: string) => void;
};

export const nuevoCtx = (s: Sesion, modulos: Set<string>, log: (m: string) => void): Ctx => ({
  s, modulos, log, az: crearAzar(20261214), sucursales: [], productos: [], clientes: [], proveedores: [], casos: new Map(), fallos: new Map(), ajenos: new Set(),
});

/** Anota un caso cubierto y guarda un ejemplo para que la persona pueda buscarlo en pantalla. */
export function caso(c: Ctx, nombre: string, ejemplo = ''): void {
  const previo = c.casos.get(nombre);
  if (previo) previo.n++;
  else c.casos.set(nombre, { n: 1, ejemplo });
}

const textoDe = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** Corre un registro; si falla lo cuenta y sigue (un caso malo no detiene la carga). */
export async function intentar<T>(c: Ctx, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (e) {
    const mensaje = textoDe(e).slice(0, 220);
    c.fallos.set(mensaje, (c.fallos.get(mensaje) ?? 0) + 1);
    return null;
  }
}

/** Crea los índices que faltan hasta `objetivo`; se rinde tras 8 fallos seguidos para no insistir en vano. */
export async function repetir(c: Ctx, nombre: string, yaHay: number, objetivo: number, fn: (i: number) => Promise<unknown>): Promise<void> {
  if (yaHay >= objetivo) return c.log(`  ${nombre}: ya hay ${yaHay}, no se agrega nada`);
  let seguidos = 0;
  let hechos = 0;
  for (let i = yaHay; i < objetivo; i++) {
    const r = await intentar(c, async () => (await fn(i), true));
    seguidos = r ? 0 : seguidos + 1;
    if (r) hechos++;
    if (seguidos >= 8) {
      c.log(`  ⚠ ${nombre}: 8 fallos seguidos; se deja la sección`);
      break;
    }
    if ((i + 1) % 25 === 0) c.log(`  ${nombre}: ${i + 1}/${objetivo}`);
  }
  c.log(`  ${nombre}: ${hechos} nuevos`);
}

export const listar = async <T = any>(c: Ctx, herramienta: string, args: Record<string, unknown> = {}): Promise<T[]> =>
  (await intentar(c, () => c.s.todos<T>(herramienta, args))) ?? [];

export const hoy = (): string => diasAtras(0);
export const hace = (dias: number): string => diasAtras(dias);
export const en = (dias: number): string => diasAtras(-dias);

/** Céntimos en múltiplos de 10, nunca menos de S/ 1. */
export const centimos = (soles: number): number => Math.max(100, Math.round(soles * 10) * 10);

/** Reparte índices en casos por cupos: `tramo(i, [['a', 10], ['b', 5]])`. Lo que sobra es el último. */
export function tramo<K extends string>(i: number, cupos: readonly (readonly [K, number])[]): K {
  const total = cupos.reduce((s, [, n]) => s + n, 0);
  let resto = i % total;
  for (const [clave, n] of cupos) {
    if (resto < n) return clave;
    resto -= n;
  }
  return cupos[cupos.length - 1]![0];
}

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Borradores nuevos de una herramienta; espera a que el relevo de eventos termine de proponerlos. */
export async function borradoresDe(c: Ctx, herramienta: string): Promise<any[]> {
  let previos = -1;
  let iguales = 0;
  for (let vuelta = 0; vuelta < 20; vuelta++) {
    const todos = await listar(c, 'borradores_listar', { estado: 'pendiente' });
    const propios = todos.filter((b: any) => b.herramienta === herramienta && !c.ajenos.has(b.id));
    iguales = propios.length === previos ? iguales + 1 : 0;
    // Sin nada todavía se espera más: el relevo de eventos puede ir atrasado.
    if (iguales >= (propios.length ? 2 : 6)) return propios;
    previos = propios.length;
    await dormir(1500);
  }
  return [];
}

/** Una deuda propuesta cuyo vencimiento ya pasó no se puede aprobar tal cual: le falta la fecha de la venta. */
const vencidaSinFecha = (b: any): boolean => b.herramienta.startsWith('deuda_crear') && !b.args?.fecha && typeof b.args?.venceEn === 'string' && b.args.venceEn < hoy();

async function aprobar(c: Ctx, b: any): Promise<any> {
  if (vencidaSinFecha(b)) {
    const fecha = new Date(Date.parse(b.args.venceEn) - 7 * 86_400_000).toISOString().slice(0, 10);
    await intentar(c, () => c.s.herramienta('borrador_corregir', { id: b.id, args: { ...b.args, fecha } }));
    caso(c, 'Bandeja: borrador corregido (fecha) antes de aprobar', b.resumen);
  }
  return intentar(c, () => c.s.herramienta('borrador_aprobar', { id: b.id }));
}

/**
 * Resuelve la bandeja como lo haría una persona: aprueba casi todo, deja `pendientes` sin tocar (primero los
 * de vencimiento pasado, para poder probar ese error) y descarta `descartados`. Devuelve lo aprobado.
 */
export async function resolverBandeja(c: Ctx, herramienta: string, o: { pendientes: number; descartados: number }): Promise<any[]> {
  const borradores = (await borradoresDe(c, herramienta)).sort((a, b) => Number(vencidaSinFecha(b)) - Number(vencidaSinFecha(a)));
  const resultados: any[] = [];
  for (const [i, b] of borradores.entries()) {
    if (i < o.pendientes) caso(c, vencidaSinFecha(b) ? 'Bandeja: pendiente que FALLA al aprobar (vencimiento pasado)' : `Bandeja: ${herramienta} pendiente de aprobar`, b.resumen);
    else if (i < o.pendientes + o.descartados) {
      await intentar(c, () => c.s.herramienta('borrador_descartar', { id: b.id, motivo: 'Se cobra o registra por fuera (caso de prueba)' }));
      caso(c, `Bandeja: ${herramienta} descartado`, b.resumen);
    } else {
      const r = await aprobar(c, b);
      if (r) resultados.push(r.resultado), caso(c, `Bandeja: ${herramienta} aprobado`, b.resumen);
    }
  }
  return resultados;
}
