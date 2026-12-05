import { and, asc, eq, sql } from 'drizzle-orm';
import { mcpCuentas, mcpServidores } from '../../../db/esquema/core-mcp.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { EMPRESA } from './comun.js';

// La cuenta de UNA persona. Además de la RLS (empresa y `solo_propias`), cada consulta filtra por la persona de la
// sesión. Las credenciales entran y salen ya cifradas.

export type FilaDeCuenta = typeof mcpCuentas.$inferSelect;

const t = mcpCuentas;
type Quien = Pick<ContextoDeEmpresa, 'usuarioId'>;
const mias = (ctx: Quien) => and(eq(t.tenantId, EMPRESA), eq(t.usuarioId, ctx.usuarioId));
const mia = (ctx: Quien, id: string) => and(mias(ctx), eq(t.id, id));

export async function listarMias(tx: Transaccion, ctx: Quien): Promise<{ cuenta: FilaDeCuenta; servidorNombre: string }[]> {
  return tx
    .select({ cuenta: t, servidorNombre: mcpServidores.nombre })
    .from(t)
    .innerJoin(mcpServidores, and(eq(mcpServidores.tenantId, t.tenantId), eq(mcpServidores.id, t.servidorId)))
    .where(mias(ctx))
    .orderBy(asc(mcpServidores.nombre), asc(t.id));
}

export async function buscarMia(tx: Transaccion, ctx: Quien, id: string, bloquear = false): Promise<FilaDeCuenta | undefined> {
  const q = tx.select().from(t).where(mia(ctx, id));
  const [fila] = await (bloquear ? q.for('update') : q);
  return fila;
}

export async function miaEnServidor(tx: Transaccion, ctx: Quien, servidorId: string): Promise<FilaDeCuenta | undefined> {
  const [fila] = await tx.select().from(t).where(and(mias(ctx), eq(t.servidorId, servidorId)));
  return fila;
}

/** La cuenta de la persona en ese servidor, creándola pendiente si no existe; anota su consentimiento. */
export async function asegurarCuenta(tx: Transaccion, ctx: Quien, servidorId: string): Promise<FilaDeCuenta> {
  const [fila] = await tx
    .insert(t)
    .values({ tenantId: EMPRESA, usuarioId: ctx.usuarioId, servidorId, consentimiento: true })
    .onConflictDoUpdate({ target: [t.tenantId, t.usuarioId, t.servidorId], set: { consentimiento: true } })
    .returning();
  if (!fila) throw new Error('No se pudo preparar la cuenta.');
  return fila;
}

export type CredencialGuardada = { cifrado: string; claveVersion: number; alcance: string | null; accesoExpiraEn: Date | null };

const columnasDe = (c: CredencialGuardada) => ({
  credencialesCifradas: c.cifrado,
  claveVersion: c.claveVersion,
  alcance: c.alcance,
  accesoExpiraEn: c.accesoExpiraEn,
  versionCredencial: sql`${t.versionCredencial} + 1`,
  ultimoError: null,
});

/** Conectar (o reconectar): la cuenta queda activa. */
export async function guardarConexion(tx: Transaccion, ctx: Quien, id: string, c: CredencialGuardada & { emisor: string }): Promise<FilaDeCuenta | undefined> {
  const [fila] = await tx.update(t).set({ ...columnasDe(c), estado: 'activa', emisor: c.emisor, refrescadoEn: null }).where(mia(ctx, id)).returning();
  return fila;
}

/** Guarda un refresco SOLO sobre la versión que se releyó bajo el candado. Devuelve la versión nueva, o `null`. */
export async function guardarRefresco(tx: Transaccion, ctx: Quien, id: string, versionVista: number, c: CredencialGuardada): Promise<number | null> {
  const [fila] = await tx
    .update(t)
    .set({ ...columnasDe(c), refrescadoEn: sql`now()` })
    .where(and(mia(ctx, id), eq(t.versionCredencial, versionVista)))
    .returning({ version: t.versionCredencial });
  return fila?.version ?? null;
}

/** `versionVista`: si entretanto la persona volvió a conectar, no se le toca la conexión nueva. */
export async function marcarReconectar(tx: Transaccion, ctx: Quien, id: string, versionVista: number | null, motivo: string): Promise<void> {
  const condicion = versionVista === null ? mia(ctx, id) : and(mia(ctx, id), eq(t.versionCredencial, versionVista));
  await tx.update(t).set({ estado: 'reconectar', ultimoError: motivo }).where(and(condicion, eq(t.estado, 'activa')));
}

export async function registrarUso(tx: Transaccion, ctx: Quien, id: string): Promise<void> {
  await tx.update(t).set({ ultimoUsoEn: sql`now()` }).where(mia(ctx, id));
}

/**
 * Anota que se va a enviar una escritura, solo si desde la confirmación no se envió ninguna otra (compara y cambia).
 * Se confirma ANTES de enviar: esa confirmación de pantalla ya no sirve para un segundo envío.
 */
export async function reservarEscritura(tx: Transaccion, ctx: Quien, id: string, enviadasAlConfirmar: number): Promise<boolean> {
  const filas = await tx
    .update(t)
    .set({ escriturasEnviadas: sql`${t.escriturasEnviadas} + 1`, ultimoUsoEn: sql`now()` })
    .where(and(mia(ctx, id), eq(t.estado, 'activa'), eq(t.escriturasEnviadas, enviadasAlConfirmar)))
    .returning({ id: t.id });
  return filas.length > 0;
}

export async function borrarCuenta(tx: Transaccion, ctx: Quien, id: string): Promise<void> {
  await tx.delete(t).where(mia(ctx, id));
}

export async function borrarTodasMias(tx: Transaccion, ctx: Quien): Promise<void> {
  await tx.delete(t).where(mias(ctx));
}
