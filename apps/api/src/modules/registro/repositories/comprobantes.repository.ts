import { and, asc, count, desc, eq, gte, inArray, lte, or, type SQL } from 'drizzle-orm';
import { MAXIMO_DE_COMPROBANTES } from '@capaz/shared';
import { clienteComercial } from '../../../db/esquema/core-maestros-ampliados.js';
import { clientes } from '../../../db/esquema/core-maestros.js';
import { registroComprobantes } from '../../../db/esquema/registro.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';

// Repositorio de comprobantes de venta y de compra anotados a mano. Un comprobante no se edita: se anula y se anota otro.

export type Comprobante = typeof registroComprobantes.$inferSelect;
export type ComprobanteConContacto = { comprobante: Comprobante; contactoNombre: string | null; contactoDocumentoTipo: string | null; contactoDocumentoNumero: string | null; contactoEsNuevoRus: boolean };
export type DatosDeComprobante = Omit<typeof registroComprobantes.$inferInsert, 'id' | 'tenantId' | 'creadoPor' | 'creadoEn' | 'actualizadoEn' | 'estado' | 'anuladoPor' | 'anuladoEn' | 'motivoAnulacion'>;
export type FiltrosDeComprobantes = { desde?: string | undefined; hasta?: string | undefined; sentido?: string | undefined; origenTipo?: string | undefined; origenId?: string | undefined; incluirAnulados: boolean };

const c = registroComprobantes;
const deEmpresa = (ctx: ContextoDeEmpresa) => eq(c.tenantId, ctx.empresaId);

/** `null` si ya hay un comprobante vigente con el mismo tipo, serie y número (la restricción única lo frenó). */
export async function insertarComprobante(tx: Transaccion, ctx: ContextoDeEmpresa, datos: DatosDeComprobante): Promise<Comprobante | null> {
  const [fila] = await tx.insert(c).values({ ...datos, tenantId: ctx.empresaId, creadoPor: ctx.usuarioId }).onConflictDoNothing().returning();
  return fila ?? null;
}

/** El comprobante vigente anotado a partir de ese origen (por ejemplo, una factura de Compras), si lo hay. */
export async function vigentePorOrigen(tx: Transaccion, ctx: ContextoDeEmpresa, origenTipo: string, origenId: string): Promise<Comprobante | null> {
  const [fila] = await tx.select().from(c).where(and(deEmpresa(ctx), eq(c.origenTipo, origenTipo), eq(c.origenId, origenId), eq(c.estado, 'vigente'))).limit(1);
  return fila ?? null;
}

/** ¿Ya hay un comprobante con ese tipo, serie y número dado de baja? Anotarlo de nuevo dejaría dos filas con el mismo correlativo. */
export async function existeBaja(tx: Transaccion, ctx: ContextoDeEmpresa, d: { sentido: string; tipo: string; serie: string; numero: string; contactoId: string | null }): Promise<boolean> {
  const [fila] = await tx
    .select({ id: c.id })
    .from(c)
    .where(and(deEmpresa(ctx), eq(c.sentido, d.sentido), eq(c.tipo, d.tipo), eq(c.serie, d.serie), eq(c.numero, d.numero), eq(c.estado, 'anulado'), eq(c.anulacion, 'baja'), d.sentido === 'compra' && d.contactoId ? eq(c.contactoId, d.contactoId) : undefined))
    .limit(1);
  return fila !== undefined;
}

async function conContacto(tx: Transaccion, ctx: ContextoDeEmpresa, donde: SQL | undefined, limite: number): Promise<ComprobanteConContacto[]> {
  const filas = await tx
    .select({ comprobante: c, nombre: clientes.nombre, documentoTipo: clientes.documentoTipo, documentoNumero: clientes.documentoNumero, esNuevoRus: clienteComercial.esNuevoRus })
    .from(c)
    .leftJoin(clientes, and(eq(clientes.tenantId, c.tenantId), eq(clientes.id, c.contactoId)))
    .leftJoin(clienteComercial, and(eq(clienteComercial.tenantId, c.tenantId), eq(clienteComercial.clienteId, c.contactoId)))
    .where(and(deEmpresa(ctx), donde))
    .orderBy(desc(c.fechaEmision), asc(c.serie), asc(c.numero), asc(c.id))
    .limit(limite);
  return filas.map((f) => ({ comprobante: f.comprobante, contactoNombre: f.nombre, contactoDocumentoTipo: f.documentoTipo, contactoDocumentoNumero: f.documentoNumero, contactoEsNuevoRus: f.esNuevoRus ?? false }));
}

export async function verComprobante(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<ComprobanteConContacto | null> {
  const [fila] = await conContacto(tx, ctx, eq(c.id, id), 1);
  return fila ?? null;
}

/** Con `for update`: nadie más lo anula mientras se decide. */
export async function bloquearComprobante(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<Comprobante | null> {
  const [fila] = await tx.select().from(c).where(and(deEmpresa(ctx), eq(c.id, id))).for('update');
  return fila ?? null;
}

/** El comprobante vigente de una cadena de correcciones. Toma toda la cadena en orden de id: dos pagos de la misma compra se turnan. */
export async function vigenteDeCadena(tx: Transaccion, ctx: ContextoDeEmpresa, primeroId: string): Promise<Comprobante | null> {
  const filas = await tx.select().from(c).where(and(deEmpresa(ctx), or(eq(c.id, primeroId), eq(c.primeroId, primeroId)))).orderBy(asc(c.id)).for('update');
  return filas.find((f) => f.estado === 'vigente') ?? null;
}

export async function anularComprobante(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, motivo: string, clase: 'error' | 'baja'): Promise<boolean> {
  const filas = await tx
    .update(c)
    .set({ estado: 'anulado', anuladoPor: ctx.usuarioId, anuladoEn: new Date(), motivoAnulacion: motivo, anulacion: clase })
    .where(and(deEmpresa(ctx), eq(c.id, id), eq(c.estado, 'vigente')))
    .returning({ id: c.id });
  return filas.length > 0;
}

function condiciones(f: FiltrosDeComprobantes): SQL[] {
  const cs: SQL[] = [];
  if (!f.incluirAnulados) cs.push(eq(c.estado, 'vigente'));
  if (f.desde) cs.push(gte(c.fechaEmision, f.desde));
  if (f.hasta) cs.push(lte(c.fechaEmision, f.hasta));
  if (f.sentido) cs.push(eq(c.sentido, f.sentido));
  if (f.origenTipo) cs.push(eq(c.origenTipo, f.origenTipo));
  if (f.origenId) cs.push(eq(c.origenId, f.origenId));
  return cs;
}

/** Del más reciente al más antiguo (si hay más del máximo, se pierden los más antiguos), con el total aunque la lista se corte. */
export async function listarComprobantes(tx: Transaccion, ctx: ContextoDeEmpresa, filtros: FiltrosDeComprobantes): Promise<{ items: ComprobanteConContacto[]; total: number }> {
  const donde = and(...condiciones(filtros));
  const [items, [total]] = await Promise.all([
    conContacto(tx, ctx, donde, MAXIMO_DE_COMPROBANTES),
    tx.select({ n: count() }).from(c).where(and(deEmpresa(ctx), donde)),
  ]);
  return { items, total: total?.n ?? 0 };
}

/** Más que esto en dos años no se suma en una sola lectura: se avisa que el dato está recortado. */
const MAXIMO_PARA_LIBROS = 20_000;

/** Todos los comprobantes emitidos desde un día, anulados incluidos: de aquí salen los registros de uno o varios meses. */
export async function comprobantesDesde(tx: Transaccion, ctx: ContextoDeEmpresa, desde: string): Promise<{ items: ComprobanteConContacto[]; recortado: boolean }> {
  const items = await conContacto(tx, ctx, gte(c.fechaEmision, desde), MAXIMO_PARA_LIBROS + 1);
  return { items: items.slice(0, MAXIMO_PARA_LIBROS), recortado: items.length > MAXIMO_PARA_LIBROS };
}

/** El documento (RUC, DNI…) de esos contactos, para reconocer la misma factura aunque el proveedor se haya creado dos veces. */
export async function documentosDeContactos(tx: Transaccion, ctx: ContextoDeEmpresa, ids: readonly string[]): Promise<Map<string, { tipo: string | null; numero: string | null }>> {
  if (ids.length === 0) return new Map();
  const filas = await tx
    .select({ id: clientes.id, tipo: clientes.documentoTipo, numero: clientes.documentoNumero })
    .from(clientes)
    .where(and(eq(clientes.tenantId, ctx.empresaId), inArray(clientes.id, [...new Set(ids)])));
  return new Map(filas.map((f) => [f.id, { tipo: f.tipo, numero: f.numero }]));
}
