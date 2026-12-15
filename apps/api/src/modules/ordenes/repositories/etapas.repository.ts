import { and, count, eq, sql } from 'drizzle-orm';
import { ordenesPedidoEtapas } from '../../../db/esquema/ordenes.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { normalizarNombre } from '../../../core/clientes/domain/normalizacion.js';
import { ETAPAS_POR_DEFECTO, ordenarEtapas, type EtapaViva } from '../domain/etapas.js';

// Etapas de producción de los pedidos. Reciben la transacción de `conEmpresa` (RLS aísla; el `where` por empresa es defensa en profundidad).

export type EtapaGuardada = typeof ordenesPedidoEtapas.$inferSelect;

const deEmpresa = (ctx: ContextoDeEmpresa) => eq(ordenesPedidoEtapas.tenantId, ctx.empresaId);

export const comoEtapaViva = (e: EtapaGuardada): EtapaViva => ({ id: e.id, nombre: e.nombre, estado: e.estado as EtapaViva['estado'], posicion: e.posicion, activa: e.activa });

/** Serializa los cambios de la configuración de etapas de una empresa (crear, ordenar y archivar no se pisan). */
export async function bloquearEtapas(tx: Transaccion, ctx: ContextoDeEmpresa): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'ordenes.pedido_etapas:' + ctx.empresaId}))`);
}

/**
 * Las etapas por defecto (D3), solo si la empresa aún no tiene ninguna (ni archivada: no se resucitan las que archivó) y el
 * módulo de pedidos está activo para ella (si no, la base rechaza escribir). Devuelve cuántas creó.
 */
export async function asegurarEtapas(tx: Transaccion, ctx: ContextoDeEmpresa): Promise<number> {
  const [hay] = await tx.select({ n: count() }).from(ordenesPedidoEtapas).where(deEmpresa(ctx));
  if ((hay?.n ?? 0) > 0) return 0;
  const r = await tx.execute<{ activo: boolean }>(sql`select core.modulo_activo(${ctx.empresaId}, 'ordenes') as activo`);
  if (!r.rows[0]?.activo) return 0;
  const filas = await tx
    .insert(ordenesPedidoEtapas)
    .values(ETAPAS_POR_DEFECTO.map((e) => ({ ...e, nombreNormalizado: normalizarNombre(e.nombre), tenantId: ctx.empresaId, creadoPor: ctx.usuarioId })))
    .onConflictDoNothing()
    .returning({ id: ordenesPedidoEtapas.id });
  return filas.length;
}

/** En el orden del tablero. Sin `incluirArchivadas`, solo las activas. */
export async function listarEtapas(tx: Transaccion, ctx: ContextoDeEmpresa, incluirArchivadas = false): Promise<EtapaGuardada[]> {
  const filas = await tx
    .select()
    .from(ordenesPedidoEtapas)
    .where(and(deEmpresa(ctx), incluirArchivadas ? undefined : eq(ordenesPedidoEtapas.activa, true)));
  return ordenarEtapas(filas).sort((a, b) => Number(!a.activa) - Number(!b.activa));
}

/** `compartir` toma la fila con `for share`: mientras alguien lleva un pedido a la etapa, nadie la archiva (y al revés con `actualizar`). */
export async function verEtapa(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, bloqueo?: 'compartir' | 'actualizar'): Promise<EtapaGuardada | null> {
  const consulta = tx.select().from(ordenesPedidoEtapas).where(and(deEmpresa(ctx), eq(ordenesPedidoEtapas.id, id)));
  const [fila] = await (bloqueo === 'compartir' ? consulta.for('share') : bloqueo === 'actualizar' ? consulta.for('update') : consulta);
  return fila ?? null;
}

export type ResultadoDeEtapa = { etapa: EtapaGuardada } | { conflicto: EtapaGuardada };

async function activaConNombre(tx: Transaccion, ctx: ContextoDeEmpresa, nombreNormalizado: string): Promise<EtapaGuardada | null> {
  const [fila] = await tx
    .select()
    .from(ordenesPedidoEtapas)
    .where(and(deEmpresa(ctx), eq(ordenesPedidoEtapas.nombreNormalizado, nombreNormalizado), eq(ordenesPedidoEtapas.activa, true)));
  return fila ?? null;
}

export async function crearEtapa(tx: Transaccion, ctx: ContextoDeEmpresa, d: { nombre: string; estado: EtapaViva['estado']; posicion: number }): Promise<ResultadoDeEtapa> {
  const nombreNormalizado = normalizarNombre(d.nombre);
  const [fila] = await tx
    .insert(ordenesPedidoEtapas)
    .values({ ...d, nombreNormalizado, tenantId: ctx.empresaId, creadoPor: ctx.usuarioId })
    .onConflictDoNothing()
    .returning();
  if (fila) return { etapa: fila };
  const existente = await activaConNombre(tx, ctx, nombreNormalizado);
  if (!existente) throw new Error('Choque de unicidad de etapas sin fila que lo explique.');
  return { conflicto: existente };
}

/** Cambia el nombre de una etapa activa. */
export async function renombrarEtapa(tx: Transaccion, ctx: ContextoDeEmpresa, actual: EtapaGuardada, nombre: string): Promise<ResultadoDeEtapa> {
  const nombreNormalizado = normalizarNombre(nombre);
  const otra = await activaConNombre(tx, ctx, nombreNormalizado);
  if (otra && otra.id !== actual.id) return { conflicto: otra };
  const [fila] = await tx.update(ordenesPedidoEtapas).set({ nombre, nombreNormalizado }).where(and(deEmpresa(ctx), eq(ordenesPedidoEtapas.id, actual.id))).returning();
  return { etapa: fila! };
}

/** Guarda el lugar de cada etapa (la primera de la lista es la 0). Como mucho, las de un estado. */
export async function guardarPosiciones(tx: Transaccion, ctx: ContextoDeEmpresa, ids: readonly string[]): Promise<void> {
  for (const [posicion, id] of ids.entries()) {
    await tx
      .update(ordenesPedidoEtapas)
      .set({ posicion })
      .where(and(deEmpresa(ctx), eq(ordenesPedidoEtapas.id, id), sql`${ordenesPedidoEtapas.posicion} <> ${posicion}`));
  }
}

export async function archivarEtapa(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<EtapaGuardada> {
  const [fila] = await tx.update(ordenesPedidoEtapas).set({ activa: false }).where(and(deEmpresa(ctx), eq(ordenesPedidoEtapas.id, id))).returning();
  return fila!;
}

/**
 * Pasa a otra etapa los pedidos abiertos que estaban en `de` (los de esa etapa y, si era la primera de su estado, los que
 * no tenían etapa), con su evento `etapa` cada uno. Un solo UPDATE; devuelve cuántos movió. Los entregados no se tocan: su
 * etapa guardada no vale cuando está archivada y caen en la primera de las que quedan.
 */
export async function pasarPedidosAbiertos(tx: Transaccion, ctx: ContextoDeEmpresa, d: { de: EtapaViva; a: EtapaViva; eraLaPrimera: boolean; nota: string }): Promise<number> {
  const r = await tx.execute(sql`
    with movidos as (
      update ordenes.pedidos set etapa_id = ${d.a.id}, actualizado_en = now()
       where tenant_id = ${ctx.empresaId} and estado = ${d.de.estado} and estado in ('confirmado', 'en_proceso', 'listo')
         and (etapa_id = ${d.de.id} or (${d.eraLaPrimera} and etapa_id is null))
      returning id)
    insert into ordenes.pedido_eventos (tenant_id, pedido_id, tipo, nota, usuario_id)
    select ${ctx.empresaId}, id, 'etapa', ${d.nota}, ${ctx.usuarioId} from movidos
    returning pedido_id`);
  return r.rows.length;
}
