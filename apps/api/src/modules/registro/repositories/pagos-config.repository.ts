import { and, eq, sql } from 'drizzle-orm';
import { MONEDAS_DE_PAGO, type MonedaDePago } from '@capaz/shared';
import { registroConfigDePagos } from '../../../db/esquema/registro-pagos.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { limitesIniciales, type LimitesDePago } from '../domain/pagos-limites.js';

// Configuración de pagos por empresa y moneda (D7). Leer nunca escribe: sin fila rigen los valores iniciales del plan. La fila
// se crea sola la primera vez que una escritura la necesita (`asegurarConfig`). El modo de un solo usuario y los horarios
// valen para toda la empresa y viajan iguales en las filas de cada moneda.

export type ConfigDePagos = {
  unSoloUsuario: boolean;
  horarios: string | null;
  limites: Record<MonedaDePago, LimitesDePago>;
  actualizadoPor: string | null;
  actualizadoEn: Date | null;
};

const c = registroConfigDePagos;
const deEmpresa = (ctx: ContextoDeEmpresa) => eq(c.tenantId, ctx.empresaId);
type Fila = typeof c.$inferSelect;

const limitesDe = (f: Fila | undefined): LimitesDePago =>
  f ? { maxPorPagoCentimos: f.maxPorPagoCentimos, maxPorDiaCentimos: f.maxPorDiaCentimos, segundaAprobacionDesdeCentimos: f.segundaAprobacionDesdeCentimos } : limitesIniciales();

function aConfig(filas: Fila[]): ConfigDePagos {
  const porMoneda = new Map(filas.map((f) => [f.moneda, f]));
  const cambiada = filas.filter((f) => f.actualizadoPor !== null).reduce<Fila | null>((a, f) => (a === null || f.actualizadoEn > a.actualizadoEn ? f : a), null);
  return {
    // Conservador: basta una fila sin el modo para que no rija en ninguna moneda.
    unSoloUsuario: filas.length > 0 && filas.every((f) => f.unSoloUsuario),
    horarios: filas.find((f) => f.horarios !== null)?.horarios ?? null,
    limites: { PEN: limitesDe(porMoneda.get('PEN')), USD: limitesDe(porMoneda.get('USD')) },
    actualizadoPor: cambiada?.actualizadoPor ?? null,
    actualizadoEn: cambiada?.actualizadoEn ?? null,
  };
}

/** La configuración vigente, sin escribir nada (las lecturas no escriben). */
export async function leerConfig(tx: Transaccion, ctx: ContextoDeEmpresa): Promise<ConfigDePagos> {
  return aConfig(await tx.select().from(c).where(deEmpresa(ctx)));
}

/** Crea las filas de cada moneda con los valores iniciales si no existen. Seguro ante dos primeras escrituras a la vez. */
export async function asegurarConfig(tx: Transaccion, ctx: ContextoDeEmpresa): Promise<void> {
  const valores = limitesIniciales();
  await tx
    .insert(c)
    .values(MONEDAS_DE_PAGO.map((moneda) => ({ tenantId: ctx.empresaId, moneda, ...valores })))
    .onConflictDoNothing();
}

/**
 * Crea la configuración si falta y la toma con `for update`: quien aprueba o cambia límites se turna con los demás de la
 * empresa, así dos aprobaciones a la vez no pasan juntas por encima del tope del día.
 */
export async function bloquearConfig(tx: Transaccion, ctx: ContextoDeEmpresa): Promise<ConfigDePagos> {
  await asegurarConfig(tx, ctx);
  return aConfig(await tx.select().from(c).where(deEmpresa(ctx)).orderBy(c.moneda).for('update'));
}

export type CambiosDeConfig = {
  moneda?: MonedaDePago;
  limites?: Partial<LimitesDePago>;
  unSoloUsuario?: boolean;
  /** `null` borra los horarios. */
  horarios?: string | null;
};

/** Guarda los cambios. Los límites van a la moneda indicada; el modo y los horarios, a todas. La configuración debe estar bloqueada. */
export async function guardarConfig(tx: Transaccion, ctx: ContextoDeEmpresa, cambios: CambiosDeConfig): Promise<void> {
  const marca = { actualizadoPor: ctx.usuarioId, actualizadoEn: sql`now()` };
  const generales = {
    ...(cambios.unSoloUsuario !== undefined && { unSoloUsuario: cambios.unSoloUsuario }),
    ...(cambios.horarios !== undefined && { horarios: cambios.horarios }),
  };
  if (Object.keys(generales).length > 0) await tx.update(c).set({ ...generales, ...marca }).where(deEmpresa(ctx));
  const l = cambios.limites;
  if (cambios.moneda && l && Object.keys(l).length > 0) {
    await tx.update(c).set({ ...l, ...marca }).where(and(deEmpresa(ctx), eq(c.moneda, cambios.moneda)));
  }
}
