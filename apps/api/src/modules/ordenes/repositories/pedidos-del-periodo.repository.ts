import { and, asc, eq, gte, lte, notInArray } from 'drizzle-orm';
import { clientes } from '../../../db/esquema/core-maestros.js';
import { ordenesPedidos } from '../../../db/esquema/ordenes.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';

const p = ordenesPedidos;

/** Los pedidos ya confirmados con fecha dentro del rango (los dos días incluidos): ni borradores ni cancelados. */
export async function pedidosVendidosEntre(tx: Transaccion, ctx: ContextoDeEmpresa, rango: { desde: string; hasta: string }) {
  return tx
    .select({ id: p.id, serie: p.serie, anio: p.anio, numero: p.numero, clienteNombre: clientes.nombre, fecha: p.fecha, totalCentimos: p.totalCentimos, igvCentimos: p.igvCentimos })
    .from(p)
    .innerJoin(clientes, and(eq(clientes.tenantId, p.tenantId), eq(clientes.id, p.clienteId)))
    .where(and(eq(p.tenantId, ctx.empresaId), notInArray(p.estado, ['borrador', 'cancelado']), gte(p.fecha, rango.desde), lte(p.fecha, rango.hasta)))
    .orderBy(asc(p.fecha), asc(p.numero));
}
