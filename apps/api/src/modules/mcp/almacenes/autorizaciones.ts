import { randomUUID } from 'node:crypto';
import { CifradoInvalido } from '../../../core/conectores/cifrado.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import type { PendienteDeAutorizacion } from '../cliente/oauth.js';
import { aadDeAutorizacion, hashDeEstado } from '../domain/reglas-oauth.js';
import * as repo from '../repositories/autorizaciones.js';
import type { ServicioMcp } from '../servicio.js';

// Autorizaciones OAuth pendientes: verificador PKCE, metadatos del emisor y registro van cifrados; el `state`, solo su
// hash. De un solo uso.

export async function guardarPendiente(s: ServicioMcp, ctx: ContextoDeEmpresa, tx: Transaccion, cuentaId: string, p: PendienteDeAutorizacion): Promise<void> {
  const id = randomUUID();
  const { cifrado, version } = s.exigirCifrador().cifrar(JSON.stringify(p), aadDeAutorizacion(ctx.empresaId, ctx.usuarioId, id));
  await repo.insertarAutorizacion(tx, ctx, { id, cuentaId, estadoHash: p.estadoHash, pendienteCifrado: cifrado, claveVersion: version });
}

export type PendienteConsumida = { cuentaId: string; pendiente: PendienteDeAutorizacion };

/**
 * Consume el `state` en una transacción PROPIA ya confirmada: aunque el canje del código falle y la herramienta se
 * revierta, ese `state` no vuelve a servir. `null` si no es de esta persona, ya se usó, venció o no se puede leer.
 */
export function consumirPendiente(s: ServicioMcp, ctx: ContextoDeEmpresa, estado: string): Promise<PendienteConsumida | null> {
  return s.enOtraTransaccion(ctx, async (tx) => {
    const fila = await repo.consumirAutorizacion(tx, ctx, hashDeEstado(estado));
    if (!fila) return null;
    try {
      const texto = s.exigirCifrador().descifrar(fila.pendienteCifrado, aadDeAutorizacion(ctx.empresaId, ctx.usuarioId, fila.id));
      return { cuentaId: fila.cuentaId, pendiente: JSON.parse(texto) as PendienteDeAutorizacion };
    } catch (error) {
      if (error instanceof CifradoInvalido) return null;
      throw error;
    }
  });
}
