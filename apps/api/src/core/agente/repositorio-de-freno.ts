import { sql } from 'drizzle-orm';
import { fuenteExternaSchema, type FuenteExterna } from '@capaz/shared';
import type { Transaccion } from '../../infra/database/con-empresa.js';

// Lo que el freno por contenido externo (`freno-externo.ts`) lee de la base. Siempre dentro de `conEmpresa`: la empresa y la persona
// salen de la sesión de la base y la política `solo_propias` impide ver conversaciones de otra persona.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Una marca que no se entiende (editada, de otra versión) frena igual: «de fuera, no se sabe de dónde». */
const DESCONOCIDA: FuenteExterna = { tipo: 'mcp', servidorId: null, catalogo: false };

const comoFuente = (x: unknown): FuenteExterna => {
  const r = fuenteExternaSchema.safeParse(x);
  return r.success ? r.data : DESCONOCIDA;
};

/**
 * Todo lo de fuera que leyó la conversación, de TODOS sus mensajes (cualquier estado, también el del turno que se reintenta) y no del
 * historial que ve el modelo, que se recorta. Si la lista de un mensaje está rota, cuenta como fuente desconocida: frena igual.
 */
export async function contenidoExternoDeLaConversacion(tx: Transaccion, conversacionId: string): Promise<FuenteExterna[]> {
  const { rows } = await tx.execute<{ fuentes: unknown }>(sql`
    select metadatos->'fuentesExternas' as fuentes from core.agente_mensajes
    where tenant_id = current_setting('app.tenant_id', true) and conversacion_id = ${conversacionId} and metadatos ? 'fuentesExternas'`);
  return rows.flatMap((f) => (Array.isArray(f.fuentes) && f.fuentes.length > 0 ? f.fuentes.map(comoFuente) : [DESCONOCIDA]));
}

/** ¿El servidor MCP es del catálogo revisado? La columna `catalogo` no cambia (lo impide un disparador). Si no existe: `false`. */
export async function esServidorDeCatalogo(tx: Transaccion, servidorId: string): Promise<boolean> {
  if (!UUID.test(servidorId)) return false;
  const { rows } = await tx.execute<{ catalogo: boolean }>(sql`
    select catalogo is not null as catalogo from core.mcp_servidores
    where tenant_id = current_setting('app.tenant_id', true) and id = ${servidorId}::uuid`);
  return rows[0]?.catalogo === true;
}
