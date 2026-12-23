import { and, asc, desc, eq, exists, gt, gte, inArray, like, lte, or } from 'drizzle-orm';
import { BANCARIZACION_CENTIMOS, DETRACCION_DESDE_CENTIMOS, referenciaDeComprobante } from '@capaz/shared';
import { clienteComercial } from '../../../db/esquema/core-maestros-ampliados.js';
import { clientes } from '../../../db/esquema/core-maestros.js';
import { registroDeudas, registroMovimientos } from '../../../db/esquema/registro.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import type { DeudaConDetraccion, PagoEnEfectivo } from '../domain/tributos-pendientes.js';

// Lo que «Mi día» avisa de los pagos a proveedores por su efecto en los tributos. Solo lee.

const m = registroMovimientos;
const d = registroDeudas;
const MAXIMO = 20;

/** Egresos en efectivo de una compra (al contado o abonando su deuda) por un monto que debió ir por banco. Sueldos y retiros no entran. */
export async function comprasPagadasEnEfectivo(tx: Transaccion, ctx: ContextoDeEmpresa, desde: string, hasta: string): Promise<PagoEnEfectivo[]> {
  const abonaUnaCompra = exists(tx.select({ id: d.id }).from(d).where(and(eq(d.tenantId, m.tenantId), eq(d.id, m.deudaId), eq(d.tipo, 'por_pagar'))));
  return tx
    .select({ id: m.id, anio: m.anio, numero: m.numero, fecha: m.fecha, montoCentimos: m.montoCentimos, contactoNombre: clientes.nombre })
    .from(m)
    .leftJoin(clientes, and(eq(clientes.tenantId, m.tenantId), eq(clientes.id, m.contactoId)))
    .where(and(
      eq(m.tenantId, ctx.empresaId), eq(m.estado, 'activo'), eq(m.tipo, 'egreso'), eq(m.medioDePago, 'efectivo'), gte(m.montoCentimos, BANCARIZACION_CENTIMOS.PEN ?? 0),
      gte(m.fecha, desde), lte(m.fecha, hasta), or(like(m.origenRef, `${referenciaDeComprobante('')}%`), abonaUnaCompra),
    ))
    .orderBy(desc(m.fecha), desc(m.numero))
    .limit(MAXIMO);
}

/** Deudas abiertas de más de S/ 700 con proveedores marcados «sujeto a detracción», con su origen para saber si es una boleta. */
export async function deudasConDetraccion(tx: Transaccion, ctx: ContextoDeEmpresa): Promise<Array<DeudaConDetraccion & { origenTipo: string | null; origenId: string | null }>> {
  return tx
    .select({ id: d.id, anio: d.anio, numero: d.numero, proveedorNombre: clientes.nombre, totalCentimos: d.totalCentimos, venceEn: d.venceEn, origenTipo: d.origenTipo, origenId: d.origenId })
    .from(d)
    .innerJoin(clientes, and(eq(clientes.tenantId, d.tenantId), eq(clientes.id, d.contactoId)))
    .innerJoin(clienteComercial, and(eq(clienteComercial.tenantId, d.tenantId), eq(clienteComercial.clienteId, d.contactoId), eq(clienteComercial.sujetoDetraccion, true)))
    .where(and(eq(d.tenantId, ctx.empresaId), eq(d.tipo, 'por_pagar'), inArray(d.estado, ['pendiente', 'parcial']), gt(d.totalCentimos, DETRACCION_DESDE_CENTIMOS)))
    .orderBy(asc(d.venceEn), asc(d.id))
    .limit(MAXIMO);
}
