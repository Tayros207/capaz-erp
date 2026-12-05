import { and, count, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { mcpAutorizaciones } from '../../../db/esquema/core-mcp.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { TIEMPO_DE_AUTORIZACION_MS } from '../domain/limites.js';
import { EMPRESA } from './comun.js';

// Autorizaciones OAuth en curso, de cada persona. El `state` solo se guarda como hash y se consume una vez.

const t = mcpAutorizaciones;
type Quien = Pick<ContextoDeEmpresa, 'usuarioId'>;
const mias = (ctx: Quien) => and(eq(t.tenantId, EMPRESA), eq(t.usuarioId, ctx.usuarioId));

export type NuevaAutorizacion = { id: string; cuentaId: string; estadoHash: string; pendienteCifrado: string; claveVersion: number };

/** El vencimiento lo pone el reloj de la base, que es con el que luego se consume. */
export async function insertarAutorizacion(tx: Transaccion, ctx: Quien, a: NuevaAutorizacion): Promise<void> {
  const expiraEn = sql`now() + make_interval(secs => ${TIEMPO_DE_AUTORIZACION_MS / 1000})`;
  await tx.insert(t).values({ ...a, tenantId: EMPRESA, usuarioId: ctx.usuarioId, expiraEn });
}

/**
 * Un solo uso: marca y devuelve en la MISMA sentencia. Dos vueltas a la vez: la segunda espera a la primera y ya la
 * encuentra usada. Vencida, ajena o inexistente: nada.
 */
export async function consumirAutorizacion(tx: Transaccion, ctx: Quien, estadoHash: string) {
  const [fila] = await tx
    .update(t)
    .set({ usadaEn: sql`now()` })
    .where(and(mias(ctx), eq(t.estadoHash, estadoHash), isNull(t.usadaEn), gt(t.expiraEn, sql`now()`)))
    .returning({ id: t.id, cuentaId: t.cuentaId, pendienteCifrado: t.pendienteCifrado });
  return fila;
}

export async function contarRecientes(tx: Transaccion, ctx: Quien, ventanaMs: number): Promise<number> {
  const desde = sql`now() - make_interval(secs => ${ventanaMs / 1000})`;
  const [fila] = await tx.select({ n: count() }).from(t).where(and(mias(ctx), gt(t.creadoEn, desde)));
  return fila?.n ?? 0;
}

/** Las que vencieron hace más de una hora ya no sirven para nada (ni para contar los intentos recientes). */
export async function purgarViejas(tx: Transaccion, ctx: Quien): Promise<void> {
  await tx.delete(t).where(and(mias(ctx), lt(t.expiraEn, sql`now() - interval '1 hour'`)));
}

export async function borrarDeCuenta(tx: Transaccion, ctx: Quien, cuentaId: string): Promise<void> {
  await tx.delete(t).where(and(mias(ctx), eq(t.cuentaId, cuentaId)));
}

export async function borrarTodasMias(tx: Transaccion, ctx: Quien): Promise<void> {
  await tx.delete(t).where(mias(ctx));
}
