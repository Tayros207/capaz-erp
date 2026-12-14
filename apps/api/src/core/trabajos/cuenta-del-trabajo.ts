import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import { registroDeudaAjustes, registroDeudas } from '../../db/esquema/registro.js';
import type { ContextoDeEmpresa, Transaccion } from '../../infra/database/con-empresa.js';

// La cuenta por cobrar de un trabajo (pedido u orden) y si dice lo mismo que él. La usan el módulo dueño del trabajo, para
// saber cuánto se cobró de verdad, y Finanzas, para no certificar lo que no cuadra. Solo lee.

export type CuentaDelTrabajo = {
  totalCentimos: number;
  abonadoCentimos: number;
  /** Lo pagado de más, según el último ajuste. */
  aFavorCentimos: number;
  /** Lo rebajado (o subido) a mano en Finanzas desde la última vez que la cuenta se ajustó al trabajo. */
  acordadoCentimos: number;
};

/** La cuenta vale lo que el trabajo, con o sin lo acordado a mano en Finanzas. */
export function cuadraConElTrabajo(c: CuentaDelTrabajo, totalDelTrabajo: number): boolean {
  const vale = c.totalCentimos - c.aFavorCentimos;
  return vale === totalDelTrabajo || vale === totalDelTrabajo + c.acordadoCentimos;
}

/**
 * Lo que falta cobrar de un trabajo. Si la cuenta cuadra manda ella; si el trabajo cambió y la cuenta todavía no, se calcula
 * con el trabajo y lo ya cobrado.
 */
export function saldoDelTrabajo(c: CuentaDelTrabajo, totalDelTrabajo: number): number {
  if (cuadraConElTrabajo(c, totalDelTrabajo)) return c.totalCentimos - c.abonadoCentimos;
  return Math.max(0, totalDelTrabajo + c.acordadoCentimos - c.abonadoCentimos);
}

type Ajuste = { montoCentimos: number; aFavorCentimos: number; origenRef: string | null };

/** `ajustes` del más nuevo al más antiguo. Los que salieron del propio trabajo (`<tipo>:<id>:…`) ya están en su total. */
export function resumirAjustes(ajustes: readonly Ajuste[], refDelTrabajo: string): Pick<CuentaDelTrabajo, 'aFavorCentimos' | 'acordadoCentimos'> {
  const desdeElTrabajo = ajustes.findIndex((a) => a.origenRef?.startsWith(`${refDelTrabajo}:`));
  const aMano = desdeElTrabajo === -1 ? ajustes : ajustes.slice(0, desdeElTrabajo);
  return { aFavorCentimos: ajustes[0]?.aFavorCentimos ?? 0, acordadoCentimos: aMano.reduce((s, a) => s + a.montoCentimos, 0) };
}

/** Las cuentas vivas de varios trabajos del mismo tipo, por id del trabajo. Los que no tienen cuenta no aparecen. */
export async function cuentasDeTrabajos(tx: Transaccion, ctx: ContextoDeEmpresa, origenTipo: string, ids: readonly string[]): Promise<Map<string, CuentaDelTrabajo>> {
  const cuentas = new Map<string, CuentaDelTrabajo>();
  if (ids.length === 0) return cuentas;
  const d = registroDeudas;
  const a = registroDeudaAjustes;
  const filas = await tx
    .select({ id: d.id, origenId: d.origenId, totalCentimos: d.totalCentimos, abonadoCentimos: d.abonadoCentimos })
    .from(d)
    .where(and(eq(d.tenantId, ctx.empresaId), eq(d.tipo, 'por_cobrar'), ne(d.estado, 'anulada'), eq(d.origenTipo, origenTipo), inArray(d.origenId, [...ids])));
  if (filas.length === 0) return cuentas;
  const ajustes = await tx
    .select({ deudaId: a.deudaId, montoCentimos: a.montoCentimos, aFavorCentimos: a.aFavorCentimos, origenRef: a.origenRef })
    .from(a)
    .where(and(eq(a.tenantId, ctx.empresaId), inArray(a.deudaId, filas.map((f) => f.id))))
    .orderBy(desc(a.creadoEn), desc(a.id));
  for (const f of filas) {
    const origenId = f.origenId!;
    const propios = ajustes.filter((x) => x.deudaId === f.id);
    cuentas.set(origenId, { totalCentimos: f.totalCentimos, abonadoCentimos: f.abonadoCentimos, ...resumirAjustes(propios, `${origenTipo}:${origenId}`) });
  }
  return cuentas;
}
