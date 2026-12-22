import { and, asc, desc, eq, gte, isNull, lte, sql } from 'drizzle-orm';
import { personalAdelantos } from '../../../db/esquema/personal.js';
import { personalAdelantoDevoluciones, personalPagoComprobantes, personalPagos } from '../../../db/esquema/personal-pagos.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';

// Lecturas y escrituras de la segunda parte de pagos (0056): el comprobante pegado a un pago y lo que hace falta para
// el resumen de un período (por fecha de pago, no por período pagado).

const k = personalPagoComprobantes;
const p = personalPagos;

/** Solo inserción: si se subió mal, se sube otro y vale el último. */
export async function guardarComprobante(tx: Transaccion, ctx: ContextoDeEmpresa, pagoId: string, archivo: { nombre: string; dataUrl: string }): Promise<void> {
  await tx.insert(k).values({ tenantId: ctx.empresaId, pagoId, archivoDataUrl: archivo.dataUrl, archivoNombre: archivo.nombre, subidoPor: ctx.usuarioId });
}

export async function ultimoComprobante(tx: Transaccion, ctx: ContextoDeEmpresa, pagoId: string): Promise<{ nombre: string; dataUrl: string; subidoEn: Date } | null> {
  const [fila] = await tx
    .select({ nombre: k.archivoNombre, dataUrl: k.archivoDataUrl, subidoEn: k.subidoEn })
    .from(k)
    .where(and(eq(k.tenantId, ctx.empresaId), eq(k.pagoId, pagoId)))
    .orderBy(desc(k.subidoEn), desc(k.id))
    .limit(1);
  return fila ?? null;
}

/** Los ids de los pagos pagados con fecha de pago en el rango, del más antiguo al más reciente (uno más que el tope, para saber si hay más). */
export async function idsDePagadosEntre(tx: Transaccion, ctx: ContextoDeEmpresa, desde: string, hasta: string, tope: number): Promise<string[]> {
  const filas = await tx
    .select({ id: p.id })
    .from(p)
    .where(and(eq(p.tenantId, ctx.empresaId), eq(p.estado, 'pagado'), gte(p.pagadoEl, desde), lte(p.pagadoEl, hasta)))
    .orderBy(asc(p.pagadoEl), asc(p.anio), asc(p.numero))
    .limit(tope + 1);
  return filas.map((f) => f.id);
}

type Suma = { cantidad: number; totalCentimos: number };
const aSuma = (f: { cantidad: number; total: string } | undefined): Suma => ({ cantidad: f?.cantidad ?? 0, totalCentimos: Number(f?.total ?? 0) });

/** Adelantos entregados en el rango (no anulados). */
export async function adelantosEntregadosEntre(tx: Transaccion, ctx: ContextoDeEmpresa, desde: string, hasta: string): Promise<Suma> {
  const a = personalAdelantos;
  const [f] = await tx
    .select({ cantidad: sql<number>`count(*)::int`, total: sql<string>`coalesce(sum(${a.montoCentimos}), 0)::text` })
    .from(a)
    .where(and(eq(a.tenantId, ctx.empresaId), eq(a.estado, 'registrado'), gte(a.fecha, desde), lte(a.fecha, hasta)));
  return aSuma(f);
}

/** Devoluciones de adelanto recibidas en el rango (no anuladas). */
export async function devolucionesEntre(tx: Transaccion, ctx: ContextoDeEmpresa, desde: string, hasta: string): Promise<Suma> {
  const v = personalAdelantoDevoluciones;
  const [f] = await tx
    .select({ cantidad: sql<number>`count(*)::int`, total: sql<string>`coalesce(sum(${v.montoCentimos}), 0)::text` })
    .from(v)
    .where(and(eq(v.tenantId, ctx.empresaId), isNull(v.anuladoEn), gte(v.fecha, desde), lte(v.fecha, hasta)));
  return aSuma(f);
}
