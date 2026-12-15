import { and, desc, eq, gte, inArray, lte, sql, type SQL } from 'drizzle-orm';
import type { MonedaDePago } from '@capaz/shared';
import { registroCuentas } from '../../../db/esquema/registro.js';
import { registroLotesDePago, registroPagos } from '../../../db/esquema/registro-pagos.js';
import { siguienteNumero } from '../../../core/correlativos/siguiente-numero.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { CLAVE_DE_LOTE_DE_PAGO } from '../domain/codigos.js';
import { codificarCursorPorInstante, type CursorPorInstante } from '../domain/cursor.js';
import type { EstadoDeLote } from '../domain/pagos-lotes.js';

// Repositorio de lotes de pago. Un lote nunca se borra (disparador): se cierra o se anula. Todo cambio de estado se pide con los
// estados de los que se parte: si otra persona lo cambió antes, no se pisa y devuelve `false`.
// `propietario`: con alcance «propios», el usuario que armó el lote.

export type Lote = typeof registroLotesDePago.$inferSelect;
/** El lote con el nombre de su cuenta de Dinero y la cuenta de sus pagos (los que están en el lote o ya se pagaron con él). */
export type LoteCompleto = Lote & { cuentaNombre: string | null; cantidadDePagos: number; cantidadPagados: number; totalPagadoCentimos: number; totalVivoCentimos: number };

export type DatosDeLote = {
  anio: number;
  fecha: string;
  moneda: MonedaDePago;
  totalCentimos: number;
  cuentaId: string | null;
  cuentaPagadoraAlias: string | null;
  cuentaPagadoraBanco: string | null;
  cuentaPagadoraUltimos4: string | null;
};

export type FiltrosDeLotes = { limite: number; cursor: CursorPorInstante | null; estado?: EstadoDeLote; desde?: string; hasta?: string };

const l = registroLotesDePago;
const p = registroPagos;
const deEmpresa = (ctx: ContextoDeEmpresa) => eq(l.tenantId, ctx.empresaId);
const delPropietario = (propietario: string | null): SQL | undefined => (propietario === null ? undefined : eq(l.creadoPor, propietario));
const sumaDe = (n: unknown): number => Number(n ?? 0);

type Conteo = { cantidadDePagos: number; cantidadPagados: number; totalPagadoCentimos: number; totalVivoCentimos: number };
const SIN_PAGOS: Conteo = { cantidadDePagos: 0, cantidadPagados: 0, totalPagadoCentimos: 0, totalVivoCentimos: 0 };

/** Para cada lote: cuántos pagos hay en él (en lote o pagados), cuántos están pagados y cuánto suman. */
async function conteosDe(tx: Transaccion, ctx: ContextoDeEmpresa, ids: readonly string[]): Promise<Map<string, Conteo>> {
  if (ids.length === 0) return new Map();
  const filas = await tx
    .select({
      loteId: p.loteId,
      cantidad: sql<string>`count(*)`,
      pagados: sql<string>`count(*) filter (where ${p.estado} = 'pagado')`,
      pagado: sql<string>`coalesce(sum(${p.montoCentimos}) filter (where ${p.estado} = 'pagado'), 0)`,
      vivo: sql<string>`coalesce(sum(${p.montoCentimos}), 0)`,
    })
    .from(p)
    .where(and(eq(p.tenantId, ctx.empresaId), inArray(p.loteId, [...ids]), inArray(p.estado, ['en_lote', 'pagado'])))
    .groupBy(p.loteId);
  return new Map(filas.map((f) => [f.loteId as string, { cantidadDePagos: sumaDe(f.cantidad), cantidadPagados: sumaDe(f.pagados), totalPagadoCentimos: sumaDe(f.pagado), totalVivoCentimos: sumaDe(f.vivo) }]));
}

function consulta(tx: Transaccion) {
  return tx
    .select({ fila: l, cuentaNombre: registroCuentas.nombre, instante: sql<string>`${l.creadoEn}::text` })
    .from(l)
    .leftJoin(registroCuentas, and(eq(registroCuentas.tenantId, l.tenantId), eq(registroCuentas.id, l.cuentaId)));
}

type Fila = Awaited<ReturnType<typeof consulta>>[number];
const completar = (f: Fila, c: Map<string, Conteo>): LoteCompleto => ({ ...f.fila, cuentaNombre: f.cuentaNombre ?? null, ...(c.get(f.fila.id) ?? SIN_PAGOS) });

/** Numera (`LOT-AAAA-NNNN`), guarda el lote armado y devuelve su id. */
export async function crearLote(tx: Transaccion, ctx: ContextoDeEmpresa, d: DatosDeLote): Promise<string> {
  const numero = await siguienteNumero(tx, CLAVE_DE_LOTE_DE_PAGO, { anio: d.anio });
  const [fila] = await tx.insert(l).values({ ...d, tenantId: ctx.empresaId, numero, creadoPor: ctx.usuarioId }).returning({ id: l.id });
  if (!fila) throw new Error('No se pudo guardar el lote.');
  return fila.id;
}

export async function verLote(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, propietario: string | null): Promise<LoteCompleto | null> {
  const [f] = await consulta(tx).where(and(deEmpresa(ctx), eq(l.id, id), delPropietario(propietario)));
  return f ? completar(f, await conteosDe(tx, ctx, [id])) : null;
}

/** Toma el lote con `for update` ANTES de tocar sus pagos: quien arma, saca, paga o anula se turna con los demás del lote. */
export async function bloquearLote(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, propietario: string | null): Promise<LoteCompleto | null> {
  await tx.select({ id: l.id }).from(l).where(and(deEmpresa(ctx), eq(l.id, id), delPropietario(propietario))).for('update');
  return verLote(tx, ctx, id, propietario);
}

export async function listarLotes(tx: Transaccion, ctx: ContextoDeEmpresa, f: FiltrosDeLotes, propietario: string | null): Promise<{ items: LoteCompleto[]; siguiente: string | null }> {
  const donde: (SQL | undefined)[] = [
    deEmpresa(ctx),
    delPropietario(propietario),
    f.estado ? eq(l.estado, f.estado) : undefined,
    f.desde ? gte(l.fecha, f.desde) : undefined,
    f.hasta ? lte(l.fecha, f.hasta) : undefined,
    f.cursor ? sql`(${l.creadoEn}, ${l.id}) < (${f.cursor.instante}::timestamptz, ${f.cursor.id}::uuid)` : undefined,
  ];
  const filas = await consulta(tx)
    .where(and(...donde))
    .orderBy(desc(l.creadoEn), desc(l.id))
    .limit(f.limite + 1);
  const pagina = filas.slice(0, f.limite);
  const conteos = await conteosDe(tx, ctx, pagina.map((x) => x.fila.id));
  const ultima = pagina.at(-1);
  return { items: pagina.map((x) => completar(x, conteos)), siguiente: filas.length > f.limite && ultima ? codificarCursorPorInstante({ instante: ultima.instante, id: ultima.fila.id }) : null };
}

/** Lo que ya sale en `dia` por lotes vivos (no anulados) en esa moneda: los pagos que están en el lote o ya se pagaron con él. */
export async function comprometidoEnLotesDelDia(tx: Transaccion, ctx: ContextoDeEmpresa, moneda: MonedaDePago, dia: string): Promise<number> {
  const [f] = await tx
    .select({ total: sql<string>`coalesce(sum(${p.montoCentimos}), 0)` })
    .from(p)
    .innerJoin(l, and(eq(l.tenantId, p.tenantId), eq(l.id, p.loteId)))
    .where(and(eq(p.tenantId, ctx.empresaId), eq(l.moneda, moneda), eq(l.fecha, dia), inArray(l.estado, ['armado', 'exportado', 'cerrado']), inArray(p.estado, ['en_lote', 'pagado'])));
  return sumaDe(f?.total);
}

export type CambiosDeLote = Partial<{
  estado: EstadoDeLote;
  totalCentimos: number;
  exportadoPor: string;
  exportadoEn: SQL;
  cerradoEn: SQL;
  anuladoPor: string;
  anuladoEn: SQL;
  motivoAnulacion: string;
}>;

/** Cambia el lote solo si sigue en uno de los estados `desde`. `false` si otra persona lo cambió antes. */
export async function cambiarLote(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, desde: readonly EstadoDeLote[], cambios: CambiosDeLote): Promise<boolean> {
  const filas = await tx
    .update(l)
    .set(cambios)
    .where(and(deEmpresa(ctx), eq(l.id, id), inArray(l.estado, [...desde])))
    .returning({ id: l.id });
  return filas.length === 1;
}
