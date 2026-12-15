import { and, desc, eq, gte, ilike, inArray, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { CLAVE_DE_PAGO } from '../domain/codigos.js';
import { ESTADOS_VIVOS_DE_PAGO, type MonedaDePago } from '@capaz/shared';
import { clientes } from '../../../db/esquema/core-maestros.js';
import { registroDeudas } from '../../../db/esquema/registro.js';
import { registroCuentasDeProveedor, registroPagos } from '../../../db/esquema/registro-pagos.js';
import { siguienteNumero } from '../../../core/correlativos/siguiente-numero.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { codificarCursorPorInstante, type CursorPorInstante } from '../domain/cursor.js';
import type { EstadoDePago } from '../domain/pagos-estados.js';

// Repositorio de pagos a proveedores. Un pago nunca se borra (disparador): se anula o se rechaza. Todo cambio de estado se
// pide con el estado del que se parte (`desde`): si otra persona lo cambió antes, no se pisa y devuelve `false`.
// `propietario`: con alcance «propios», el usuario dueño de los pagos.

export type Pago = typeof registroPagos.$inferSelect;
/** El pago con lo que lo rodea: su deuda, el proveedor y la cuenta de destino (sin número). */
export type PagoCompleto = Pago & {
  proveedorId: string;
  proveedorNombre: string;
  deudaTipo: string;
  deudaEstado: string;
  deudaAnio: number;
  deudaNumero: number;
  deudaTotalCentimos: number;
  deudaAbonadoCentimos: number;
  cuenta: { id: string; banco: string; tipoNumero: string; ultimos4: string; titular: string; moneda: string; estado: string } | null;
};

export type DatosDePago = {
  deudaId: string;
  cuentaDestinoId: string | null;
  montoCentimos: number;
  moneda: MonedaDePago;
  concepto: string;
  venceEn: string;
};

export type FiltrosDePagos = {
  limite: number;
  cursor: CursorPorInstante | null;
  estado?: EstadoDePago;
  proveedorId?: string;
  desde?: string;
  hasta?: string;
  buscar?: string;
};

const p = registroPagos;
const d = registroDeudas;
const k = registroCuentasDeProveedor;
const deEmpresa = (ctx: ContextoDeEmpresa) => eq(p.tenantId, ctx.empresaId);
const delPropietario = (propietario: string | null): SQL | undefined => (propietario === null ? undefined : eq(p.creadoPor, propietario));
const VIVOS = [...ESTADOS_VIVOS_DE_PAGO];
const sumaDe = (n: unknown): number => Number(n ?? 0);

function conContexto(tx: Transaccion) {
  return tx
    .select({
      fila: p,
      proveedorId: d.contactoId,
      proveedorNombre: clientes.nombre,
      deudaTipo: d.tipo,
      deudaEstado: d.estado,
      deudaAnio: d.anio,
      deudaNumero: d.numero,
      deudaTotalCentimos: d.totalCentimos,
      deudaAbonadoCentimos: d.abonadoCentimos,
      cuenta: { id: k.id, banco: k.banco, tipoNumero: k.tipoNumero, ultimos4: k.ultimos4, titular: k.titular, moneda: k.moneda, estado: k.estado },
      instante: sql<string>`${p.creadoEn}::text`,
    })
    .from(p)
    .innerJoin(d, and(eq(d.tenantId, p.tenantId), eq(d.id, p.deudaId)))
    .innerJoin(clientes, and(eq(clientes.tenantId, d.tenantId), eq(clientes.id, d.contactoId)))
    .leftJoin(k, and(eq(k.tenantId, p.tenantId), eq(k.id, p.cuentaDestinoId)));
}

type FilaCompleta = Awaited<ReturnType<typeof conContexto>>[number];
function aCompleto(f: FilaCompleta): PagoCompleto {
  const { fila, instante: _i, cuenta, ...resto } = f;
  return { ...fila, ...resto, cuenta: cuenta && cuenta.id ? cuenta : null };
}

/** Numera (`PAG-AAAA-NNNN`), guarda el pago pendiente y devuelve su id. */
export async function crearPago(tx: Transaccion, ctx: ContextoDeEmpresa, anio: number, datos: DatosDePago): Promise<string> {
  const numero = await siguienteNumero(tx, CLAVE_DE_PAGO, { anio });
  const [fila] = await tx.insert(p).values({ ...datos, tenantId: ctx.empresaId, anio, numero, creadoPor: ctx.usuarioId }).returning({ id: p.id });
  if (!fila) throw new Error('No se pudo guardar el pago.');
  return fila.id;
}

export async function verPago(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, propietario: string | null): Promise<PagoCompleto | null> {
  const [f] = await conContexto(tx).where(and(deEmpresa(ctx), eq(p.id, id), delPropietario(propietario)));
  return f ? aCompleto(f) : null;
}

/** Los pagos pedidos, sin bloquearlos (para resumir lo que se va a confirmar). */
export async function verPagos(tx: Transaccion, ctx: ContextoDeEmpresa, ids: readonly string[], propietario: string | null): Promise<Map<string, PagoCompleto>> {
  if (ids.length === 0) return new Map();
  const filas = await conContexto(tx).where(and(deEmpresa(ctx), inArray(p.id, [...ids]), delPropietario(propietario)));
  return new Map(filas.map((f) => [f.fila.id, aCompleto(f)]));
}

/** Los pagos pedidos, tomados con `for update` (en orden de id: dos aprobaciones cruzadas no se traban). */
export async function bloquearPagos(tx: Transaccion, ctx: ContextoDeEmpresa, ids: readonly string[], propietario: string | null): Promise<Map<string, PagoCompleto>> {
  if (ids.length === 0) return new Map();
  await tx
    .select({ id: p.id })
    .from(p)
    .where(and(deEmpresa(ctx), inArray(p.id, [...ids]), delPropietario(propietario)))
    .orderBy(p.id)
    .for('update');
  const filas = await conContexto(tx).where(and(deEmpresa(ctx), inArray(p.id, [...ids]), delPropietario(propietario)));
  return new Map(filas.map((f) => [f.fila.id, aCompleto(f)]));
}

export async function listarPagos(tx: Transaccion, ctx: ContextoDeEmpresa, f: FiltrosDePagos, propietario: string | null): Promise<{ items: PagoCompleto[]; siguiente: string | null }> {
  const palabra = f.buscar ? `%${f.buscar.replace(/[\\%_]/g, '\\$&')}%` : null;
  const donde: (SQL | undefined)[] = [
    deEmpresa(ctx),
    delPropietario(propietario),
    f.estado ? eq(p.estado, f.estado) : undefined,
    f.proveedorId ? eq(d.contactoId, f.proveedorId) : undefined,
    f.desde ? gte(p.venceEn, f.desde) : undefined,
    f.hasta ? lte(p.venceEn, f.hasta) : undefined,
    palabra ? or(ilike(p.concepto, palabra), ilike(clientes.nombre, palabra), sql`('PAG-' || ${p.anio} || '-' || lpad(${p.numero}::text, 4, '0')) ilike ${palabra}`) : undefined,
    f.cursor ? sql`(${p.creadoEn}, ${p.id}) < (${f.cursor.instante}::timestamptz, ${f.cursor.id}::uuid)` : undefined,
  ];
  const filas = await conContexto(tx)
    .where(and(...donde))
    .orderBy(desc(p.creadoEn), desc(p.id))
    .limit(f.limite + 1);
  const pagina = filas.slice(0, f.limite);
  const ultima = pagina.at(-1);
  return { items: pagina.map(aCompleto), siguiente: filas.length > f.limite && ultima ? codificarCursorPorInstante({ instante: ultima.instante, id: ultima.fila.id }) : null };
}

/** Lo que otros pagos vivos (pendientes, aprobados o en lote) ya comprometen de una deuda. La deuda debe estar bloqueada. */
export async function comprometidoEnLaDeuda(tx: Transaccion, ctx: ContextoDeEmpresa, deudaId: string, excluirPagoId?: string): Promise<number> {
  const [f] = await tx
    .select({ total: sql<string>`coalesce(sum(${p.montoCentimos}), 0)` })
    .from(p)
    .where(and(deEmpresa(ctx), eq(p.deudaId, deudaId), inArray(p.estado, VIVOS), excluirPagoId ? ne(p.id, excluirPagoId) : undefined));
  return sumaDe(f?.total);
}

/**
 * Lo aprobado, en lote o pagado en `dia` (el día local de la empresa, según cuándo se completó la aprobación) en esa moneda.
 * Con la configuración bloqueada, dos aprobaciones a la vez se turnan y ven la suma una de la otra.
 */
export async function comprometidoDelDia(tx: Transaccion, ctx: ContextoDeEmpresa, moneda: MonedaDePago, dia: string, zona: string, excluirPagoId?: string): Promise<number> {
  const [f] = await tx
    .select({ total: sql<string>`coalesce(sum(${p.montoCentimos}), 0)` })
    .from(p)
    .where(
      and(
        deEmpresa(ctx),
        eq(p.moneda, moneda),
        inArray(p.estado, ['aprobado', 'en_lote', 'pagado']),
        sql`(${p.aprobadoEn} at time zone ${zona})::date = ${dia}::date`,
        excluirPagoId ? ne(p.id, excluirPagoId) : undefined,
      ),
    );
  return sumaDe(f?.total);
}

/** Los pagos de un lote (con `bloquear`, tomados con `for update` en orden de id). `propietario`: ver `listarPagos`. */
export async function pagosDelLote(tx: Transaccion, ctx: ContextoDeEmpresa, loteId: string, propietario: string | null, bloquear = false): Promise<PagoCompleto[]> {
  const donde = and(deEmpresa(ctx), eq(p.loteId, loteId), delPropietario(propietario));
  if (bloquear) await tx.select({ id: p.id }).from(p).where(donde).orderBy(p.id).for('update');
  const filas = await conContexto(tx).where(donde).orderBy(p.anio, p.numero, p.id);
  return filas.map(aCompleto);
}

/** Pagos del proveedor con ese monto y un vencimiento entre `desde` y `hasta` que aún cuentan (ni anulados ni rechazados). */
export async function pagosParecidos(
  tx: Transaccion,
  ctx: ContextoDeEmpresa,
  q: { proveedorId: string; montoCentimos: number; desde: string; hasta: string },
): Promise<Array<{ id: string; anio: number; numero: number; estado: string; venceEn: string; montoCentimos: number; proveedorId: string }>> {
  return tx
    .select({ id: p.id, anio: p.anio, numero: p.numero, estado: p.estado, venceEn: p.venceEn, montoCentimos: p.montoCentimos, proveedorId: d.contactoId })
    .from(p)
    .innerJoin(d, and(eq(d.tenantId, p.tenantId), eq(d.id, p.deudaId)))
    .where(and(deEmpresa(ctx), eq(d.contactoId, q.proveedorId), eq(p.montoCentimos, q.montoCentimos), gte(p.venceEn, q.desde), lte(p.venceEn, q.hasta), inArray(p.estado, [...VIVOS, 'pagado'])));
}

/** Cuántos pagos vivos (pendientes, aprobados o en lote) tienen esa cuenta de destino. */
export async function contarPagosVivosConCuenta(tx: Transaccion, ctx: ContextoDeEmpresa, cuentaId: string): Promise<number> {
  const [f] = await tx
    .select({ n: sql<string>`count(*)` })
    .from(p)
    .where(and(deEmpresa(ctx), eq(p.cuentaDestinoId, cuentaId), inArray(p.estado, VIVOS)));
  return sumaDe(f?.n);
}

export type CambiosDePago = Partial<{
  cuentaDestinoId: string | null;
  montoCentimos: number;
  concepto: string;
  venceEn: string;
  estado: EstadoDePago;
  aprobadores: string[];
  aprobadoEn: SQL | null;
  rechazadoPor: string | null;
  rechazadoEn: SQL | null;
  motivoRechazo: string | null;
  anuladoPor: string | null;
  anuladoEn: SQL | null;
  motivoAnulacion: string | null;
  /** Lotes (P3): al entrar a un lote se anota; al salir (sacado o fallido) vuelve a `null`. */
  loteId: string | null;
  movimientoId: string;
  pagadoPor: string;
  pagadoEn: SQL;
}>;

/** Cambia el pago solo si sigue en el estado `desde`. `false` si otra persona lo cambió antes. */
export async function cambiarPago(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, desde: EstadoDePago, cambios: CambiosDePago): Promise<boolean> {
  const filas = await tx
    .update(p)
    .set(cambios)
    .where(and(deEmpresa(ctx), eq(p.id, id), eq(p.estado, desde)))
    .returning({ id: p.id });
  return filas.length === 1;
}
