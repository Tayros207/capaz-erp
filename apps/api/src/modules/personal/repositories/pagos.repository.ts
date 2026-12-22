import { and, asc, desc, eq, gte, inArray, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { personalColaboradores } from '../../../db/esquema/personal.js';
import { personalPagoComprobantes, personalPagoConceptos, personalPagos } from '../../../db/esquema/personal-pagos.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { codificarCursorPorFecha, type CursorPorFecha } from '../domain/cursor.js';
import type { LineaConTipo } from '../domain/pago.js';
import { adelantosPorId, type Adelanto } from './adelantos.repository.js';

// Repositorio de pagos al personal. Un pago y sus líneas son de solo inserción: la base únicamente deja cambiar las
// columnas de pago y de anulación (y un disparador cuida el orden de los estados).

export type FilaDePago = typeof personalPagos.$inferSelect;
export type ConceptoDePago = typeof personalPagoConceptos.$inferSelect & { adelanto: Adelanto | null };
export type Pago = FilaDePago & { colaboradorNombre: string; documentoTipo: string | null; documentoNumero: string | null; conceptos: ConceptoDePago[]; tieneComprobante: boolean };
export type DatosDePago = {
  colaboradorId: string;
  periodoDesde: string;
  periodoHasta: string;
  baseCentimos: number;
  extrasCentimos: number;
  descuentosCentimos: number;
  aPagarCentimos: number;
  nota: string | null;
  reemplazaA: string | null;
  tipo?: 'periodo' | 'suelto';
};
export type FiltrosDePagos = { limite: number; cursor: CursorPorFecha | null; estado: 'pagados' | 'por_pagar' | 'anulados' | 'todos'; colaboradorId?: string; desde?: string; hasta?: string };

const p = personalPagos;
const c = personalPagoConceptos;
const deEmpresa = (ctx: ContextoDeEmpresa) => eq(p.tenantId, ctx.empresaId);
const ESTADO_DE_FILTRO = { pagados: 'pagado', por_pagar: 'pendiente', anulados: 'anulado' } as const;

export async function insertarPago(tx: Transaccion, ctx: ContextoDeEmpresa, datos: DatosDePago, lineas: readonly LineaConTipo[]): Promise<string> {
  const [fila] = await tx.insert(p).values({ ...datos, tenantId: ctx.empresaId, creadoPor: ctx.usuarioId }).returning({ id: p.id });
  if (!fila) throw new Error('No se pudo guardar el pago.');
  if (lineas.length > 0) {
    await tx.insert(c).values(lineas.map((l) => ({ tenantId: ctx.empresaId, pagoId: fila.id, orden: l.orden, tipo: l.tipo, clase: l.clase, montoCentimos: l.montoCentimos, descripcion: l.descripcion, adelantoId: l.adelantoId })));
  }
  return fila.id;
}

/** Completa las filas con el nombre y el documento de la persona, sus líneas y el estado actual de cada adelanto descontado. */
async function completar(tx: Transaccion, ctx: ContextoDeEmpresa, filas: readonly FilaDePago[]): Promise<Pago[]> {
  if (filas.length === 0) return [];
  const personas = await tx
    .select({ id: personalColaboradores.id, nombre: personalColaboradores.nombre, documentoTipo: personalColaboradores.documentoTipo, documentoNumero: personalColaboradores.documentoNumero })
    .from(personalColaboradores)
    .where(and(eq(personalColaboradores.tenantId, ctx.empresaId), inArray(personalColaboradores.id, [...new Set(filas.map((f) => f.colaboradorId))])));
  const lineas = await tx.select().from(c).where(and(eq(c.tenantId, ctx.empresaId), inArray(c.pagoId, filas.map((f) => f.id)))).orderBy(asc(c.pagoId), asc(c.orden));
  const adelantos = new Map((await adelantosPorId(tx, ctx, [...new Set(lineas.flatMap((l) => (l.adelantoId ? [l.adelantoId] : [])))])).map((a) => [a.id, a]));
  const persona = new Map(personas.map((x) => [x.id, x]));
  const k = personalPagoComprobantes;
  const conComprobante = new Set((await tx.selectDistinct({ pagoId: k.pagoId }).from(k).where(and(eq(k.tenantId, ctx.empresaId), inArray(k.pagoId, filas.map((f) => f.id))))).map((x) => x.pagoId));
  return filas.map((f) => ({
    ...f,
    colaboradorNombre: persona.get(f.colaboradorId)?.nombre ?? '',
    documentoTipo: persona.get(f.colaboradorId)?.documentoTipo ?? null,
    documentoNumero: persona.get(f.colaboradorId)?.documentoNumero ?? null,
    conceptos: lineas.filter((l) => l.pagoId === f.id).map((l) => ({ ...l, adelanto: l.adelantoId ? (adelantos.get(l.adelantoId) ?? null) : null })),
    tieneComprobante: conComprobante.has(f.id),
  }));
}

export async function verPago(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<Pago | null> {
  const filas = await tx.select().from(p).where(and(deEmpresa(ctx), eq(p.id, id)));
  return (await completar(tx, ctx, filas))[0] ?? null;
}

/** Varios pagos completos, en el orden de los ids pedidos. */
export async function pagosPorId(tx: Transaccion, ctx: ContextoDeEmpresa, ids: readonly string[]): Promise<Pago[]> {
  if (ids.length === 0) return [];
  const porId = new Map((await completar(tx, ctx, await tx.select().from(p).where(and(deEmpresa(ctx), inArray(p.id, [...ids]))))).map((f) => [f.id, f]));
  return ids.flatMap((id) => porId.get(id) ?? []);
}

/** La fila sola, sin bloquear ni completar (para el resumen de una crítica). */
export async function filaDePago(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<FilaDePago | null> {
  const [fila] = await tx.select().from(p).where(and(deEmpresa(ctx), eq(p.id, id)));
  return fila ?? null;
}

/** Cuántos pagos POR PAGAR descuentan alguno de esos adelantos. */
export async function pendientesQueDescuentan(tx: Transaccion, ctx: ContextoDeEmpresa, adelantoIds: readonly string[]): Promise<number> {
  if (adelantoIds.length === 0) return 0;
  const [f] = await tx
    .select({ n: sql<number>`count(distinct ${p.id})::int` })
    .from(c)
    .innerJoin(p, and(eq(p.tenantId, c.tenantId), eq(p.id, c.pagoId)))
    .where(and(eq(c.tenantId, ctx.empresaId), inArray(c.adelantoId, [...adelantoIds]), eq(p.estado, 'pendiente')));
  return f?.n ?? 0;
}

/** Toma la fila con `for update`: dos personas pagando o anulando lo mismo se turnan. */
export async function bloquearPago(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<FilaDePago | null> {
  const [fila] = await tx.select().from(p).where(and(deEmpresa(ctx), eq(p.id, id))).for('update');
  return fila ?? null;
}

/** Los adelantos que ese pago descuenta (para bloquearlos antes de pagar o de anular). */
export async function adelantosDelPago(tx: Transaccion, ctx: ContextoDeEmpresa, pagoId: string): Promise<Array<{ adelantoId: string; montoCentimos: number }>> {
  const filas = await tx.select({ adelantoId: c.adelantoId, montoCentimos: c.montoCentimos }).from(c).where(and(eq(c.tenantId, ctx.empresaId), eq(c.pagoId, pagoId)));
  return filas.flatMap((f) => (f.adelantoId ? [{ adelantoId: f.adelantoId, montoCentimos: f.montoCentimos }] : []));
}

export type DatosDeCobro = { numero: number; anio: number; pagadoEl: string; medioDePago: string; numeroDeOperacion: string | null };

/** De «pendiente» a «pagado». `false` si ya no estaba pendiente. */
export async function marcarPagado(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, d: DatosDeCobro): Promise<boolean> {
  const filas = await tx
    .update(p)
    .set({ estado: 'pagado', ...d, pagadoPor: ctx.usuarioId, pagadoEn: sql`now()` })
    .where(and(deEmpresa(ctx), eq(p.id, id), eq(p.estado, 'pendiente')))
    .returning({ id: p.id });
  return filas.length === 1;
}

/** A «anulado» desde el estado indicado (descartar uno pendiente o anular uno pagado). `false` si ya había cambiado. */
export async function anularPago(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, desde: 'pendiente' | 'pagado', motivo: string | null): Promise<boolean> {
  const filas = await tx
    .update(p)
    .set({ estado: 'anulado', anuladoEn: sql`now()`, anuladoPor: ctx.usuarioId, motivoAnulacion: motivo })
    .where(and(deEmpresa(ctx), eq(p.id, id), eq(p.estado, desde)))
    .returning({ id: p.id });
  return filas.length === 1;
}

/** Otro pago de período vivo de esa persona que cubra alguno de esos días, si lo hay. Los pagos sueltos no cuentan. */
export async function pagoVivoQueSePisa(tx: Transaccion, ctx: ContextoDeEmpresa, colaboradorId: string, desde: string, hasta: string, exceptoId?: string): Promise<FilaDePago | null> {
  const [fila] = await tx
    .select()
    .from(p)
    .where(and(deEmpresa(ctx), eq(p.colaboradorId, colaboradorId), eq(p.tipo, 'periodo'), ne(p.estado, 'anulado'), lte(p.periodoDesde, hasta), gte(p.periodoHasta, desde), exceptoId ? ne(p.id, exceptoId) : undefined))
    .orderBy(asc(p.periodoDesde))
    .limit(1);
  return fila ?? null;
}

/** Orden `(último día del período, id)` descendente. `limite` ya viene validado (1 a 100). */
export async function listarPagos(tx: Transaccion, ctx: ContextoDeEmpresa, f: FiltrosDePagos): Promise<{ items: Pago[]; siguiente: string | null }> {
  const donde: (SQL | undefined)[] = [
    deEmpresa(ctx),
    f.estado === 'todos' ? undefined : eq(p.estado, ESTADO_DE_FILTRO[f.estado]),
    f.colaboradorId ? eq(p.colaboradorId, f.colaboradorId) : undefined,
    f.desde ? gte(p.periodoHasta, f.desde) : undefined,
    f.hasta ? lte(p.periodoHasta, f.hasta) : undefined,
    f.cursor ? sql`(${p.periodoHasta}, ${p.id}) < (${f.cursor.fecha}::date, ${f.cursor.id}::uuid)` : undefined,
  ];
  const filas = await tx.select().from(p).where(and(...donde)).orderBy(desc(p.periodoHasta), desc(p.id)).limit(f.limite + 1);
  const pagina = filas.slice(0, f.limite);
  const ultima = pagina.at(-1);
  return { items: await completar(tx, ctx, pagina), siguiente: filas.length > f.limite && ultima ? codificarCursorPorFecha({ fecha: ultima.periodoHasta, id: ultima.id }) : null };
}

/** Para la pantalla de pagar: los pagos por pagar y los pagados cuyo período termina desde ese día. */
export async function pagosVivosDesde(tx: Transaccion, ctx: ContextoDeEmpresa, desde: string): Promise<Pago[]> {
  const filas = await tx
    .select()
    .from(p)
    .where(and(deEmpresa(ctx), or(eq(p.estado, 'pendiente'), and(eq(p.estado, 'pagado'), gte(p.periodoHasta, desde)))))
    .orderBy(asc(p.periodoDesde), asc(p.id))
    .limit(2000);
  return completar(tx, ctx, filas);
}

/** El último día pagado de cada persona (clave: colaborador). Un pago suelto no adelanta el período que toca. */
export async function ultimoPagadoHasta(tx: Transaccion, ctx: ContextoDeEmpresa): Promise<Map<string, string>> {
  const filas = await tx.select({ colaboradorId: p.colaboradorId, hasta: sql<string>`max(${p.periodoHasta})::text` }).from(p).where(and(deEmpresa(ctx), eq(p.estado, 'pagado'), eq(p.tipo, 'periodo'))).groupBy(p.colaboradorId);
  return new Map(filas.map((f) => [f.colaboradorId, f.hasta]));
}

/** Los períodos ya pagados (sin los sueltos) que terminan desde ese día, para saber hasta dónde está pagada cada persona sin huecos. */
export async function periodosPagadosDesde(tx: Transaccion, ctx: ContextoDeEmpresa, desde: string): Promise<Array<{ colaboradorId: string; desde: string; hasta: string }>> {
  return tx
    .select({ colaboradorId: p.colaboradorId, desde: p.periodoDesde, hasta: p.periodoHasta })
    .from(p)
    .where(and(deEmpresa(ctx), eq(p.estado, 'pagado'), eq(p.tipo, 'periodo'), gte(p.periodoHasta, desde)));
}

/** Cuántos pagos por pagar (de período o sueltos) tiene esa persona. */
export async function pagosPorPagarDe(tx: Transaccion, ctx: ContextoDeEmpresa, colaboradorId: string): Promise<number> {
  const [f] = await tx.select({ n: sql<number>`count(*)::int` }).from(p).where(and(deEmpresa(ctx), eq(p.colaboradorId, colaboradorId), eq(p.estado, 'pendiente')));
  return f?.n ?? 0;
}

/** Los pagos vivos que descuentan ese adelanto: `pagado` impide anularlo; los `pendiente` se rehacen sin esa línea. */
export async function pagosQueDescuentan(tx: Transaccion, ctx: ContextoDeEmpresa, adelantoId: string): Promise<FilaDePago[]> {
  const filas = await tx
    .select({ pago: p })
    .from(c)
    .innerJoin(p, and(eq(p.tenantId, c.tenantId), eq(p.id, c.pagoId)))
    .where(and(eq(c.tenantId, ctx.empresaId), eq(c.adelantoId, adelantoId), ne(p.estado, 'anulado')))
    .orderBy(asc(p.id));
  return filas.map((f) => f.pago);
}
