import { and, asc, count, eq, isNotNull, sql } from 'drizzle-orm';
import { mcpServidores } from '../../../db/esquema/core-mcp.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { EMPRESA } from './comun.js';

// Servidores MCP de la empresa. Todo dentro de `conEmpresa` (RLS); nunca se borran: se apagan.

export type FilaDeServidor = typeof mcpServidores.$inferSelect;

const deLaEmpresa = eq(mcpServidores.tenantId, EMPRESA);

export const listarServidores = (tx: Transaccion): Promise<FilaDeServidor[]> =>
  tx.select().from(mcpServidores).where(deLaEmpresa).orderBy(asc(mcpServidores.nombre), asc(mcpServidores.id));

export async function buscarServidor(tx: Transaccion, id: string): Promise<FilaDeServidor | undefined> {
  const [fila] = await tx.select().from(mcpServidores).where(and(deLaEmpresa, eq(mcpServidores.id, id)));
  return fila;
}

export async function buscarPorUrl(tx: Transaccion, url: string): Promise<FilaDeServidor | undefined> {
  const [fila] = await tx.select().from(mcpServidores).where(and(deLaEmpresa, eq(mcpServidores.url, url)));
  return fila;
}

export async function contarAMedida(tx: Transaccion): Promise<number> {
  const [fila] = await tx.select({ n: count() }).from(mcpServidores).where(and(deLaEmpresa, isNotNull(mcpServidores.url)));
  return fila?.n ?? 0;
}

/** Activa (o vuelve a encender) un servidor del catálogo. Su dirección y su emisor salen del código. */
export async function activarDeCatalogo(tx: Transaccion, s: { catalogo: string; nombre: string; operacionesNuevas: string; usuarioId: string }): Promise<FilaDeServidor> {
  const [fila] = await tx
    .insert(mcpServidores)
    .values({ tenantId: EMPRESA, catalogo: s.catalogo, nombre: s.nombre, operacionesNuevas: s.operacionesNuevas, creadoPor: s.usuarioId })
    .onConflictDoUpdate({ target: [mcpServidores.tenantId, mcpServidores.catalogo], targetWhere: sql.raw('catalogo is not null'), set: { estado: 'activo' } })
    .returning();
  if (!fila) throw new Error('No se pudo activar el servidor.');
  return fila;
}

/** `null` si esa dirección ya estaba agregada. */
export async function insertarAMedida(tx: Transaccion, s: { nombre: string; url: string; emisor: string; usuarioId: string }): Promise<FilaDeServidor | null> {
  const [fila] = await tx
    .insert(mcpServidores)
    .values({ tenantId: EMPRESA, url: s.url, emisor: s.emisor, nombre: s.nombre, creadoPor: s.usuarioId })
    .onConflictDoNothing()
    .returning();
  return fila ?? null;
}

export type CambiosDeServidor = { nombre?: string; estado?: string; operacionesNuevas?: string };

export async function editarServidor(tx: Transaccion, id: string, cambios: CambiosDeServidor): Promise<FilaDeServidor | undefined> {
  const [fila] = await tx.update(mcpServidores).set(cambios).where(and(deLaEmpresa, eq(mcpServidores.id, id))).returning();
  return fila;
}
