import { and, desc, eq, gte, lt, sql, type SQL } from 'drizzle-orm';
import type { AccionDePago, EntidadDeEventoDePago } from '@capaz/shared';
import { registroPagoEventos } from '../../../db/esquema/registro-pagos.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { codificarCursorPorInstante, type CursorPorInstante } from '../domain/cursor.js';

// Historial de pagos: solo se agrega (disparador `core.rechazar_cambio` de la 0051). Cada cambio de estado escribe aquí
// EN LA MISMA transacción que lo hizo; si el cambio se revierte, el evento también.

export type EventoDePago = typeof registroPagoEventos.$inferSelect;

export type NuevoEventoDePago = {
  entidad: EntidadDeEventoDePago;
  pagoId?: string;
  loteId?: string;
  cuentaId?: string;
  accion: AccionDePago;
  estadoAnterior?: string | null;
  estadoNuevo?: string | null;
  motivo?: string | null;
  /** Solo datos que pueden verse: nunca un número de cuenta. */
  datos?: Record<string, unknown>;
};

const e = registroPagoEventos;

export async function anotarEvento(tx: Transaccion, ctx: ContextoDeEmpresa, ev: NuevoEventoDePago): Promise<void> {
  await tx.insert(e).values({
    tenantId: ctx.empresaId,
    entidad: ev.entidad,
    pagoId: ev.pagoId ?? null,
    loteId: ev.loteId ?? null,
    cuentaId: ev.cuentaId ?? null,
    accion: ev.accion,
    estadoAnterior: ev.estadoAnterior ?? null,
    estadoNuevo: ev.estadoNuevo ?? null,
    usuarioId: ctx.usuarioId,
    motivo: ev.motivo ?? null,
    datos: ev.datos ?? {},
  });
}

/** Los últimos hechos de un pago, del más reciente al más antiguo. */
export async function eventosDePago(tx: Transaccion, ctx: ContextoDeEmpresa, pagoId: string, limite: number): Promise<EventoDePago[]> {
  return tx
    .select()
    .from(e)
    .where(and(eq(e.tenantId, ctx.empresaId), eq(e.pagoId, pagoId)))
    .orderBy(desc(e.creadoEn), desc(e.id))
    .limit(limite);
}

/** Cuántas veces ocurrió una acción sobre un lote (p. ej. cuántas veces se exportó). */
export async function contarEventosDeLote(tx: Transaccion, ctx: ContextoDeEmpresa, loteId: string, accion: AccionDePago): Promise<number> {
  const [f] = await tx
    .select({ n: sql<string>`count(*)` })
    .from(e)
    .where(and(eq(e.tenantId, ctx.empresaId), eq(e.entidad, 'lote'), eq(e.loteId, loteId), eq(e.accion, accion)));
  return Number(f?.n ?? 0);
}

export type FiltrosDeHistorial = {
  limite: number;
  cursor: CursorPorInstante | null;
  pagoId?: string;
  loteId?: string;
  usuarioId?: string;
  entidad?: EntidadDeEventoDePago;
  accion?: AccionDePago;
  /** Días de la empresa (`AAAA-MM-DD`), desde y hasta incluidos, en la zona horaria de la empresa. */
  desde?: string;
  hasta?: string;
  zona?: string;
};

/** El historial de la empresa, del más reciente al más antiguo, por páginas. */
export async function listarEventos(tx: Transaccion, ctx: ContextoDeEmpresa, f: FiltrosDeHistorial): Promise<{ items: EventoDePago[]; siguiente: string | null }> {
  const donde: (SQL | undefined)[] = [
    eq(e.tenantId, ctx.empresaId),
    f.pagoId ? eq(e.pagoId, f.pagoId) : undefined,
    f.loteId ? eq(e.loteId, f.loteId) : undefined,
    f.usuarioId ? eq(e.usuarioId, f.usuarioId) : undefined,
    f.entidad ? eq(e.entidad, f.entidad) : undefined,
    f.accion ? eq(e.accion, f.accion) : undefined,
    f.desde ? gte(e.creadoEn, sql`(${f.desde}::date)::timestamp at time zone ${f.zona ?? 'UTC'}`) : undefined,
    f.hasta ? lt(e.creadoEn, sql`((${f.hasta}::date + 1)::timestamp) at time zone ${f.zona ?? 'UTC'}`) : undefined,
    f.cursor ? sql`(${e.creadoEn}, ${e.id}) < (${f.cursor.instante}::timestamptz, ${f.cursor.id}::uuid)` : undefined,
  ];
  const filas = await tx
    .select({ fila: e, instante: sql<string>`${e.creadoEn}::text` })
    .from(e)
    .where(and(...donde))
    .orderBy(desc(e.creadoEn), desc(e.id))
    .limit(f.limite + 1);
  const pagina = filas.slice(0, f.limite);
  const ultima = pagina.at(-1);
  return { items: pagina.map((x) => x.fila), siguiente: filas.length > f.limite && ultima ? codificarCursorPorInstante({ instante: ultima.instante, id: ultima.fila.id }) : null };
}
