import { and, eq } from 'drizzle-orm';
import { mcpRegistros } from '../../../db/esquema/core-mcp.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { EMPRESA } from './comun.js';

// Capaz registrado como cliente OAuth ante un emisor (uno por servidor, emisor y dirección de retorno).

const t = mcpRegistros;

export async function leerRegistroCifrado(tx: Transaccion, servidorId: string, emisor: string, redirectUri: string): Promise<string | null> {
  const [fila] = await tx
    .select({ cifrado: t.registroCifrado })
    .from(t)
    .where(and(eq(t.tenantId, EMPRESA), eq(t.servidorId, servidorId), eq(t.emisor, emisor), eq(t.redirectUri, redirectUri)));
  return fila?.cifrado ?? null;
}

export type NuevoRegistro = { servidorId: string; emisor: string; redirectUri: string; origen: string; registroCifrado: string; claveVersion: number };

/** Si ya había uno (p. ej. cifrado con una clave que se rotó), lo reemplaza. */
export async function guardarRegistroCifrado(tx: Transaccion, r: NuevoRegistro): Promise<void> {
  await tx
    .insert(t)
    .values({ ...r, tenantId: EMPRESA })
    .onConflictDoUpdate({ target: [t.tenantId, t.servidorId, t.emisor, t.redirectUri], set: { origen: r.origen, registroCifrado: r.registroCifrado, claveVersion: r.claveVersion } });
}
