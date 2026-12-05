import { and, asc, eq, sql } from 'drizzle-orm';
import { mcpOperaciones } from '../../../db/esquema/core-mcp.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import type { Clasificacion } from '../domain/catalogo.js';
import type { DefinicionDeOperacion, EstadoDeOperacion } from '../domain/clasificacion.js';
import type { FilaFijada } from '../domain/veredicto-de-fila.js';
import { EMPRESA } from './comun.js';

// Operaciones FIJADAS de cada servidor (de toda la empresa). Regla: si la definición o su huella cambian, la revisión
// se borra en la misma sentencia (la base además lo exige con un disparador).

export type FilaDeOperacion = Omit<typeof mcpOperaciones.$inferSelect, 'clasificacion' | 'estado'> & FilaFijada;

const t = mcpOperaciones;
const delServidor = (servidorId: string) => and(eq(t.tenantId, EMPRESA), eq(t.servidorId, servidorId));

export async function listarOperaciones(tx: Transaccion, servidorId: string): Promise<FilaDeOperacion[]> {
  return (await tx.select().from(t).where(delServidor(servidorId)).orderBy(asc(t.nombre))) as FilaDeOperacion[];
}

export async function buscarOperacion(tx: Transaccion, servidorId: string, nombre: string, bloquear = false): Promise<FilaDeOperacion | undefined> {
  const q = tx.select().from(t).where(and(delServidor(servidorId), eq(t.nombre, nombre)));
  const [fila] = await (bloquear ? q.for('update') : q);
  return fila as FilaDeOperacion | undefined;
}

export type Fijado = { servidorId: string; nombre: string; hashEsquema: string; definicion: DefinicionDeOperacion; estado: EstadoDeOperacion };

/**
 * Guarda lo que el servidor publica. Nueva: sin revisión (escritura). La misma huella: solo se anota que se vio.
 * Otra huella: se guarda la nueva, SIN revisión, apagada y marcada como cambiada.
 */
export async function fijar(tx: Transaccion, f: Fijado): Promise<void> {
  const igual = sql`${t.hashEsquema} = excluded.hash_esquema`;
  const siIgual = (actual: unknown, siCambia: ReturnType<typeof sql>) => sql`case when ${igual} then ${actual} else ${siCambia} end`;
  await tx
    .insert(t)
    .values({ tenantId: EMPRESA, servidorId: f.servidorId, nombre: f.nombre, hashEsquema: f.hashEsquema, definicion: f.definicion, estado: f.estado })
    .onConflictDoUpdate({
      target: [t.tenantId, t.servidorId, t.nombre],
      set: {
        definicion: siIgual(t.definicion, sql`excluded.definicion`),
        hashEsquema: sql`excluded.hash_esquema`,
        clasificacion: siIgual(t.clasificacion, sql`'escritura'`),
        estado: siIgual(t.estado, sql`'apagada'`),
        revisadaPor: siIgual(t.revisadaPor, sql`null`),
        revisadaEn: siIgual(t.revisadaEn, sql`null`),
        cambiada: sql`${t.cambiada} or ${t.hashEsquema} <> excluded.hash_esquema`,
        vistaEn: sql`now()`,
      },
    });
}

/** El servidor publica algo que no se puede comparar (p. ej. el nombre repetido): apagada y sin revisión. */
export async function marcarCambiada(tx: Transaccion, id: string): Promise<void> {
  await tx
    .update(t)
    .set({ cambiada: true, estado: 'apagada', clasificacion: 'escritura', revisadaPor: null, revisadaEn: null, vistaEn: sql`now()` })
    .where(and(eq(t.tenantId, EMPRESA), eq(t.id, id)));
}

/** Una definición que ya no se puede guardar deja de estar fijada: así no se sigue usando la anterior. */
export async function olvidar(tx: Transaccion, id: string): Promise<void> {
  await tx.delete(t).where(and(eq(t.tenantId, EMPRESA), eq(t.id, id)));
}

export type Revision = { clasificacion: Clasificacion; estado: EstadoDeOperacion; revisadaPor: string };

/** La revisión no toca la definición ni la huella: vale exactamente para lo que el veredicto miró. */
export async function guardarRevision(tx: Transaccion, id: string, r: Revision): Promise<FilaDeOperacion> {
  const [fila] = await tx
    .update(t)
    .set({ clasificacion: r.clasificacion, estado: r.estado, revisadaPor: r.revisadaPor, revisadaEn: sql`now()`, cambiada: false })
    .where(and(eq(t.tenantId, EMPRESA), eq(t.id, id)))
    .returning();
  if (!fila) throw new Error('No se pudo guardar la revisión.');
  return fila as FilaDeOperacion;
}

/** Serializa los refrescos y guardados de un mismo servidor. */
export async function bloquearListado(tx: Transaccion, servidorId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`mcp-operaciones:${servidorId}`}))`);
}
