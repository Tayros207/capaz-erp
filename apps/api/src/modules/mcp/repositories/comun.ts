import { sql } from 'drizzle-orm';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { ESPERA_DEL_CANDADO_MS } from '../domain/limites.js';

/** La empresa de la transacción (regla 4): nunca un argumento. */
export const EMPRESA = sql`current_setting('app.tenant_id', true)`;

/** Desde aquí y hasta el final de la transacción, ningún candado se espera más que esto. */
export async function limitarEsperaDeCandados(tx: Transaccion): Promise<void> {
  await tx.execute(sql.raw(`set local lock_timeout = '${ESPERA_DEL_CANDADO_MS}ms'`));
}

/** ¿El error es de `lock_timeout`? (Drizzle envuelve el de PostgreSQL en `cause`.) */
export function esEsperaDeCandado(error: unknown): boolean {
  const e = error as { code?: unknown; cause?: { code?: unknown } } | null;
  return e?.cause?.code === '55P03' || e?.code === '55P03';
}
