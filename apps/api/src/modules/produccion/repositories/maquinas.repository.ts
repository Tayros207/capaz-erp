import { and, asc, desc, eq, getTableColumns, isNull, ne, sql } from 'drizzle-orm';
import { produccionMantenimientos, produccionMaquinas } from '../../../db/esquema/produccion.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';

// Máquinas y mantenimientos. La RLS aísla; el `where` por empresa es defensa en profundidad.

const m = produccionMaquinas;
const h = produccionMantenimientos;
export type Maquina = typeof m.$inferSelect & { ultimoPreventivo: string | null };
export type Mantenimiento = typeof h.$inferSelect;
const deEmpresa = (ctx: ContextoDeEmpresa) => eq(m.tenantId, ctx.empresaId);

// Las columnas de fuera van escritas a mano: con una sola tabla drizzle las deja sin prefijo y se confundirían con las de dentro.
const columnas = {
  ...getTableColumns(m),
  ultimoPreventivo: sql<string | null>`(select max(x.fecha)::text from produccion.mantenimientos x where x.tenant_id = produccion.maquinas.tenant_id and x.maquina_id = produccion.maquinas.id and x.tipo = 'preventivo' and x.anulado_en is null)`,
};

export async function listarMaquinas(tx: Transaccion, ctx: ContextoDeEmpresa, incluirArchivadas: boolean): Promise<Maquina[]> {
  return tx.select(columnas).from(m).where(and(deEmpresa(ctx), incluirArchivadas ? undefined : isNull(m.archivadaEn))).orderBy(asc(m.nombreNormalizado), asc(m.id));
}

/** `bloquear` toma antes la fila: dos cambios a la vez se turnan. */
export async function verMaquina(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, bloquear = false): Promise<Maquina | null> {
  const donde = and(deEmpresa(ctx), eq(m.id, id));
  if (bloquear) await tx.select({ id: m.id }).from(m).where(donde).for('update');
  const [fila] = await tx.select(columnas).from(m).where(donde);
  return fila ?? null;
}

/** ¿Otra máquina sin archivar se llama igual? */
export async function nombreOcupado(tx: Transaccion, ctx: ContextoDeEmpresa, normalizado: string, excepto?: string): Promise<boolean> {
  const filas = await tx.select({ id: m.id }).from(m).where(and(deEmpresa(ctx), eq(m.nombreNormalizado, normalizado), isNull(m.archivadaEn), excepto ? ne(m.id, excepto) : undefined)).limit(1);
  return filas.length > 0;
}

export type DatosDeMaquina = Pick<typeof m.$inferInsert, 'nombre' | 'nombreNormalizado' | 'detalle' | 'cadaDias' | 'desdeEl'>;

/** `null` si otra transacción creó el mismo nombre a la vez. */
export async function insertarMaquina(tx: Transaccion, ctx: ContextoDeEmpresa, d: DatosDeMaquina): Promise<string | null> {
  const [fila] = await tx.insert(m).values({ ...d, tenantId: ctx.empresaId, creadoPor: ctx.usuarioId }).onConflictDoNothing().returning({ id: m.id });
  return fila?.id ?? null;
}

export async function actualizarMaquina(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, cambios: Partial<typeof m.$inferInsert>): Promise<void> {
  await tx.update(m).set(cambios).where(and(deEmpresa(ctx), eq(m.id, id)));
}

const MAXIMO_DE_HISTORIAL = 100;

export async function mantenimientosDe(tx: Transaccion, ctx: ContextoDeEmpresa, maquinaId: string): Promise<Mantenimiento[]> {
  return tx.select().from(h).where(and(eq(h.tenantId, ctx.empresaId), eq(h.maquinaId, maquinaId))).orderBy(desc(h.fecha), desc(h.creadoEn)).limit(MAXIMO_DE_HISTORIAL);
}

export async function insertarMantenimiento(tx: Transaccion, ctx: ContextoDeEmpresa, d: Pick<typeof h.$inferInsert, 'maquinaId' | 'fecha' | 'tipo' | 'queSeHizo' | 'costoCentimos' | 'quien'>): Promise<string> {
  const [fila] = await tx.insert(h).values({ ...d, tenantId: ctx.empresaId, creadoPor: ctx.usuarioId }).returning({ id: h.id });
  if (!fila) throw new Error('No se pudo anotar el mantenimiento.');
  return fila.id;
}

export async function verMantenimiento(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<Mantenimiento | null> {
  const [fila] = await tx.select().from(h).where(and(eq(h.tenantId, ctx.empresaId), eq(h.id, id)));
  return fila ?? null;
}

/** Anula si seguía vivo; si ya estaba anulado no cambia nada. */
export async function anularMantenimiento(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<void> {
  await tx.update(h).set({ anuladoEn: sql`now()`, anuladoPor: ctx.usuarioId }).where(and(eq(h.tenantId, ctx.empresaId), eq(h.id, id), isNull(h.anuladoEn)));
}
