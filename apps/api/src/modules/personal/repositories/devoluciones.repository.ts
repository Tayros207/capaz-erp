import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { personalAdelantoDevoluciones } from '../../../db/esquema/personal-pagos.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';

// Devoluciones de adelanto (0056): lo que la persona devuelve en dinero, fuera de un pago. Solo inserción; una mal
// puesta se anula con su motivo (la base únicamente deja cambiar las columnas de anulación).

export type Devolucion = typeof personalAdelantoDevoluciones.$inferSelect;
export type DatosDeDevolucion = { adelantoId: string; montoCentimos: number; fecha: string; medioDePago: string; nota: string | null };

const v = personalAdelantoDevoluciones;
const deEmpresa = (ctx: ContextoDeEmpresa) => eq(v.tenantId, ctx.empresaId);

export async function insertarDevolucion(tx: Transaccion, ctx: ContextoDeEmpresa, datos: DatosDeDevolucion): Promise<Devolucion> {
  const [fila] = await tx.insert(v).values({ ...datos, tenantId: ctx.empresaId, creadoPor: ctx.usuarioId }).returning();
  if (!fila) throw new Error('No se pudo guardar la devolución.');
  return fila;
}

export async function verDevolucion(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, opciones: { bloquear?: boolean } = {}): Promise<Devolucion | null> {
  const consulta = tx.select().from(v).where(and(deEmpresa(ctx), eq(v.id, id)));
  const [fila] = opciones.bloquear ? await consulta.for('update') : await consulta;
  return fila ?? null;
}

/** A anulada. `false` si ya lo estaba. */
export async function anularDevolucion(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, motivo: string): Promise<boolean> {
  const filas = await tx
    .update(v)
    .set({ anuladoEn: sql`now()`, anuladoPor: ctx.usuarioId, motivoAnulacion: motivo })
    .where(and(deEmpresa(ctx), eq(v.id, id), isNull(v.anuladoEn)))
    .returning({ id: v.id });
  return filas.length === 1;
}

/** Las de un adelanto, la más reciente primero (hasta 100; anuladas incluidas). */
export async function devolucionesDe(tx: Transaccion, ctx: ContextoDeEmpresa, adelantoId: string): Promise<Devolucion[]> {
  return tx.select().from(v).where(and(deEmpresa(ctx), eq(v.adelantoId, adelantoId))).orderBy(desc(v.creadoEn), desc(v.id)).limit(100);
}

export async function contarDevolucionesVivas(tx: Transaccion, ctx: ContextoDeEmpresa, adelantoId: string): Promise<number> {
  const [f] = await tx.select({ n: sql<number>`count(*)::int` }).from(v).where(and(deEmpresa(ctx), eq(v.adelantoId, adelantoId), isNull(v.anuladoEn)));
  return f?.n ?? 0;
}
