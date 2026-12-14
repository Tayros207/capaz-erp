import { and, desc, eq, sql } from 'drizzle-orm';
import type { AjusteDeConstanciaDto, ConstanciaDto, PagoDeConstanciaDto } from '@capaz/shared';
import { clientes } from '../../../db/esquema/core-maestros.js';
import { registroConstancias, registroDeudas } from '../../../db/esquema/registro.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { codigoDeConstancia } from '../domain/constancia.js';
import { codigoDeDeuda, type TipoDeDeuda } from '../domain/codigos.js';

// Constancias de cancelación: se insertan y se leen. Anularlas es cosa de la base (0048).

const c = registroConstancias;

export type DatosDeConstancia = {
  numero: number;
  anio: number;
  deudaId: string;
  clienteNombre: string;
  clienteDocumento: string | null;
  concepto: string;
  totalOriginalCentimos: number;
  totalCentimos: number;
  aFavorCentimos: number;
  pagos: PagoDeConstanciaDto[];
  ajustes: AjusteDeConstanciaDto[];
};

export async function insertarConstancia(tx: Transaccion, ctx: ContextoDeEmpresa, datos: DatosDeConstancia): Promise<void> {
  await tx.insert(c).values({ ...datos, tenantId: ctx.empresaId, creadoPor: ctx.usuarioId });
}

/** «RUC 20601234567», o `null` si el cliente no tiene documento anotado. */
export async function documentoDelCliente(tx: Transaccion, ctx: ContextoDeEmpresa, clienteId: string): Promise<string | null> {
  const [f] = await tx
    .select({ tipo: clientes.documentoTipo, numero: clientes.documentoNumero })
    .from(clientes)
    .where(and(eq(clientes.tenantId, ctx.empresaId), eq(clientes.id, clienteId)));
  if (!f?.numero) return null;
  return f.tipo && f.tipo !== 'otro' ? `${f.tipo.toUpperCase()} ${f.numero}` : f.numero;
}

async function nombresDe(tx: Transaccion, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const r = await tx.execute<{ usuario_id: string; nombre: string }>(sql`select usuario_id, nombre from core.v_miembros where usuario_id in (${sql.join(ids.map((i) => sql`${i}`), sql`, `)})`);
  return new Map(r.rows.map((f) => [f.usuario_id, f.nombre]));
}

/** Las constancias de una deuda, de la más nueva a la más antigua (la vigente, si hay, es la primera). */
export async function constanciasDeDeuda(tx: Transaccion, ctx: ContextoDeEmpresa, deudaId: string): Promise<ConstanciaDto[]> {
  const filas = await tx
    .select({ f: c, tipo: registroDeudas.tipo, anio: registroDeudas.anio, numero: registroDeudas.numero })
    .from(c)
    .innerJoin(registroDeudas, and(eq(registroDeudas.tenantId, c.tenantId), eq(registroDeudas.id, c.deudaId)))
    .where(and(eq(c.tenantId, ctx.empresaId), eq(c.deudaId, deudaId)))
    .orderBy(desc(c.creadoEn), desc(c.id));
  const nombres = await nombresDe(tx, [...new Set(filas.map((x) => x.f.creadoPor))]);
  return filas.map(({ f, tipo, anio, numero }) => ({
    id: f.id,
    codigo: codigoDeConstancia(f.anio, f.numero),
    deudaId: f.deudaId,
    deudaCodigo: codigoDeDeuda(tipo as TipoDeDeuda, anio, numero),
    clienteNombre: f.clienteNombre,
    clienteDocumento: f.clienteDocumento,
    concepto: f.concepto,
    totalOriginalCentimos: f.totalOriginalCentimos,
    totalCentimos: f.totalCentimos,
    aFavorCentimos: f.aFavorCentimos,
    pagos: f.pagos as PagoDeConstanciaDto[],
    ajustes: f.ajustes as AjusteDeConstanciaDto[],
    estado: f.estado as ConstanciaDto['estado'],
    emitidaEn: f.creadoEn.toISOString(),
    emitidaPorNombre: nombres.get(f.creadoPor) ?? null,
    anuladaEn: f.anuladaEn?.toISOString() ?? null,
    motivoAnulacion: f.motivoAnulacion,
  }));
}
