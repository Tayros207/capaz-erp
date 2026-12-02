import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import { empresaConfig } from '../../../db/esquema/core.js';
import { ordenesEnlaces } from '../../../db/esquema/ordenes.js';
import { VENTANA_DE_VISTA_MS } from '../../../core/publico/enlace.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import type { EntradaDeSeguimiento } from '../domain/seguimiento.js';

// Enlaces de seguimiento. Solo se guarda el sha256 del token. La RLS aísla y el `where` por empresa es defensa en profundidad.

const t = ordenesEnlaces;
export type EnlaceDePedido = typeof t.$inferSelect;
const deEmpresa = (ctx: ContextoDeEmpresa) => eq(t.tenantId, ctx.empresaId);

export async function crearEnlaceDePedido(tx: Transaccion, ctx: ContextoDeEmpresa, d: { pedidoId: string; tokenHash: string; venceEn: Date }): Promise<EnlaceDePedido> {
  const [fila] = await tx.insert(t).values({ ...d, tenantId: ctx.empresaId, creadoPor: ctx.usuarioId }).returning();
  if (!fila) throw new Error('No se pudo crear el enlace.');
  return fila;
}

export async function enlacesDePedido(tx: Transaccion, ctx: ContextoDeEmpresa, pedidoId: string): Promise<EnlaceDePedido[]> {
  return tx.select().from(t).where(and(deEmpresa(ctx), eq(t.pedidoId, pedidoId))).orderBy(desc(t.creadoEn), asc(t.id));
}

export async function verEnlaceDePedido(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<EnlaceDePedido | null> {
  const [fila] = await tx.select().from(t).where(and(deEmpresa(ctx), eq(t.id, id)));
  return fila ?? null;
}

/** Lo busca la página pública ya dentro de la empresa que resolvió el grupo de sistema. */
export async function enlaceDePedidoPorHash(tx: Transaccion, ctx: ContextoDeEmpresa, tokenHash: string): Promise<EnlaceDePedido | null> {
  const [fila] = await tx.select().from(t).where(and(deEmpresa(ctx), eq(t.tokenHash, tokenHash)));
  return fila ?? null;
}

/** Revoca si estaba vivo; `null` si ya estaba revocado (la herramienta es idempotente). */
export async function revocarEnlaceDePedido(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<EnlaceDePedido | null> {
  const [fila] = await tx.update(t).set({ revocadoEn: sql`now()` }).where(and(deEmpresa(ctx), eq(t.id, id), isNull(t.revocadoEn))).returning();
  return fila ?? null;
}

/** Todos los vivos de un pedido: cuando pasa a ser de otro cliente, quien tenía el enlace deja de verlo. */
export async function revocarEnlacesDelPedido(tx: Transaccion, ctx: ContextoDeEmpresa, pedidoId: string): Promise<void> {
  await tx.update(t).set({ revocadoEn: sql`now()` }).where(and(deEmpresa(ctx), eq(t.pedidoId, pedidoId), isNull(t.revocadoEn)));
}

/** Suma una vista si no se contó otra en la última hora, en una sola sentencia. */
export async function contarVistaDePedido(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<void> {
  await tx
    .update(t)
    .set({ vistas: sql`${t.vistas} + 1`, ultimaVistaEn: sql`now()` })
    .where(and(deEmpresa(ctx), eq(t.id, id), sql`(${t.ultimaVistaEn} is null or ${t.ultimaVistaEn} <= now() - make_interval(secs => ${VENTANA_DE_VISTA_MS / 1000}))`));
}

/** El encabezado de la página pública: los mismos datos del documento impreso. */
export async function empresaParaSeguimiento(tx: Transaccion, ctx: ContextoDeEmpresa): Promise<EntradaDeSeguimiento['empresa']> {
  const [f] = await tx.select().from(empresaConfig).where(eq(empresaConfig.tenantId, ctx.empresaId));
  return f ?? null;
}
