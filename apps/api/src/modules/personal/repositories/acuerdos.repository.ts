import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { personalAcuerdosDePago } from '../../../db/esquema/personal-pagos.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';

// Acuerdos de pago: cuánto gana cada persona por período. Solo inserción: cambiar uno es cerrarlo y crear otro.

export type Acuerdo = typeof personalAcuerdosDePago.$inferSelect;
export type DatosDeAcuerdo = { colaboradorId: string; periodo: string; montoCentimos: number; medioHabitual: string; vigenteDesde: string; porFaltaCentimos?: number | null };

const a = personalAcuerdosDePago;
const deEmpresa = (ctx: ContextoDeEmpresa) => eq(a.tenantId, ctx.empresaId);

/** Cierra el vigente de esa persona, si lo hay. */
export async function cerrarAcuerdoVigente(tx: Transaccion, ctx: ContextoDeEmpresa, colaboradorId: string): Promise<void> {
  await tx.update(a).set({ cerradoEn: sql`now()` }).where(and(deEmpresa(ctx), eq(a.colaboradorId, colaboradorId), isNull(a.cerradoEn)));
}

export async function insertarAcuerdo(tx: Transaccion, ctx: ContextoDeEmpresa, datos: DatosDeAcuerdo): Promise<Acuerdo> {
  const [fila] = await tx.insert(a).values({ ...datos, tenantId: ctx.empresaId, creadoPor: ctx.usuarioId }).returning();
  if (!fila) throw new Error('No se pudo guardar el acuerdo de pago.');
  return fila;
}

/** Todos los de una persona, el más reciente primero (el vigente, si existe, va primero). */
export async function acuerdosDe(tx: Transaccion, ctx: ContextoDeEmpresa, colaboradorId: string): Promise<Acuerdo[]> {
  return tx.select().from(a).where(and(deEmpresa(ctx), eq(a.colaboradorId, colaboradorId))).orderBy(desc(a.creadoEn), desc(a.id)).limit(50);
}

/** El vigente de cada persona de la empresa (clave: colaborador). */
export async function acuerdosVigentes(tx: Transaccion, ctx: ContextoDeEmpresa): Promise<Map<string, Acuerdo>> {
  const filas = await tx.select().from(a).where(and(deEmpresa(ctx), isNull(a.cerradoEn)));
  return new Map(filas.map((f) => [f.colaboradorId, f]));
}

/** Desde qué día se lleva la cuenta de cada persona: el `vigente_desde` de su primer acuerdo. */
export async function controlDesdePorColaborador(tx: Transaccion, ctx: ContextoDeEmpresa): Promise<Map<string, string>> {
  const filas = await tx.select({ colaboradorId: a.colaboradorId, desde: sql<string>`min(${a.vigenteDesde})::text` }).from(a).where(deEmpresa(ctx)).groupBy(a.colaboradorId);
  return new Map(filas.map((f) => [f.colaboradorId, f.desde]));
}
