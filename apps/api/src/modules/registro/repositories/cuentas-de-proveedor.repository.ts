import { and, desc, eq, inArray, isNull, ne, sql, type SQL } from 'drizzle-orm';
import type { BancoDePago, MonedaDePago, TipoDeNumeroDeCuenta } from '@capaz/shared';
import { clientes } from '../../../db/esquema/core-maestros.js';
import { registroCuentasDeProveedor } from '../../../db/esquema/registro-pagos.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { codificarCursorPorInstante, type CursorPorInstante } from '../domain/cursor.js';

// Cuentas de destino de los proveedores. El número viaja cifrado y solo `numeroCifradoDe` lo entrega: las listas y las vistas
// usan `CuentaConProveedor`, que no lo trae. Una cuenta nunca se edita: solo cambia de estado (disparador de la 0051).

export type CuentaDeProveedor = typeof registroCuentasDeProveedor.$inferSelect;
/** La cuenta sin el número cifrado: lo único que sale del repositorio hacia las listas y los pagos. */
export type CuentaConProveedor = Omit<CuentaDeProveedor, 'numeroCifrado' | 'claveVersion'> & { proveedorNombre: string };

export type DatosDeCuenta = {
  id: string;
  proveedorId: string;
  banco: BancoDePago;
  tipoNumero: TipoDeNumeroDeCuenta;
  numeroCifrado: string;
  claveVersion: number;
  ultimos4: string;
  titular: string;
  moneda: MonedaDePago;
  reemplazaAId: string | null;
};

export type FiltrosDeCuentas = { limite: number; cursor: CursorPorInstante | null; proveedorId?: string; incluirInactivas: boolean };

const a = registroCuentasDeProveedor;
const deEmpresa = (ctx: ContextoDeEmpresa) => eq(a.tenantId, ctx.empresaId);

const columnasPublicas = {
  id: a.id,
  tenantId: a.tenantId,
  proveedorId: a.proveedorId,
  banco: a.banco,
  tipoNumero: a.tipoNumero,
  ultimos4: a.ultimos4,
  titular: a.titular,
  moneda: a.moneda,
  estado: a.estado,
  reemplazaAId: a.reemplazaAId,
  creadaPor: a.creadaPor,
  creadaEn: a.creadaEn,
  verificadaPor: a.verificadaPor,
  verificadaEn: a.verificadaEn,
  inactivadaPor: a.inactivadaPor,
  inactivadaEn: a.inactivadaEn,
  motivoInactivacion: a.motivoInactivacion,
  proveedorNombre: clientes.nombre,
};

function conProveedor(tx: Transaccion) {
  return tx
    .select({ ...columnasPublicas, instante: sql<string>`${a.creadaEn}::text` })
    .from(a)
    .innerJoin(clientes, and(eq(clientes.tenantId, a.tenantId), eq(clientes.id, a.proveedorId)));
}

type FilaConInstante = CuentaConProveedor & { instante: string };
const sinInstante = ({ instante: _i, ...fila }: FilaConInstante): CuentaConProveedor => fila;

/** El contacto, si existe y es un proveedor activo (tipo `proveedor` o `ambos`, ni archivado ni fusionado). */
export async function verProveedor(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<{ id: string; nombre: string; esProveedor: boolean; activo: boolean } | null> {
  const [f] = await tx
    .select({ id: clientes.id, nombre: clientes.nombre, tipo: clientes.tipo, archivadoEn: clientes.archivadoEn, fusionadoEn: clientes.fusionadoEn })
    .from(clientes)
    .where(and(eq(clientes.tenantId, ctx.empresaId), eq(clientes.id, id)));
  if (!f) return null;
  return { id: f.id, nombre: f.nombre, esProveedor: f.tipo === 'proveedor' || f.tipo === 'ambos', activo: f.archivadoEn === null && f.fusionadoEn === null };
}

export async function insertarCuenta(tx: Transaccion, ctx: ContextoDeEmpresa, d: DatosDeCuenta): Promise<void> {
  await tx.insert(a).values({ ...d, tenantId: ctx.empresaId, creadaPor: ctx.usuarioId });
}

export async function verCuenta(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<CuentaConProveedor | null> {
  const [f] = await conProveedor(tx).where(and(deEmpresa(ctx), eq(a.id, id)));
  return f ? sinInstante(f) : null;
}

/** Toma la cuenta con `for update` para cambiar su estado sin pisar a otra persona que la verifica o desactiva a la vez. */
export async function bloquearCuenta(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<CuentaConProveedor | null> {
  await tx.select({ id: a.id }).from(a).where(and(deEmpresa(ctx), eq(a.id, id))).for('update');
  return verCuenta(tx, ctx, id);
}

export async function listarCuentas(tx: Transaccion, ctx: ContextoDeEmpresa, f: FiltrosDeCuentas): Promise<{ items: CuentaConProveedor[]; siguiente: string | null }> {
  const donde: (SQL | undefined)[] = [
    deEmpresa(ctx),
    f.proveedorId ? eq(a.proveedorId, f.proveedorId) : undefined,
    f.incluirInactivas ? undefined : ne(a.estado, 'inactiva'),
    f.cursor ? sql`(${a.creadaEn}, ${a.id}) < (${f.cursor.instante}::timestamptz, ${f.cursor.id}::uuid)` : undefined,
  ];
  const filas = await conProveedor(tx)
    .where(and(...donde))
    .orderBy(desc(a.creadaEn), desc(a.id))
    .limit(f.limite + 1);
  const pagina = filas.slice(0, f.limite);
  const ultima = pagina.at(-1);
  return { items: pagina.map(sinInstante), siguiente: filas.length > f.limite && ultima ? codificarCursorPorInstante({ instante: ultima.instante, id: ultima.id }) : null };
}

/** Las cuentas vivas del proveedor que podrían ser la misma (banco, tipo y últimos 4), con su número cifrado para compararlo. */
export async function cuentasParecidas(
  tx: Transaccion,
  ctx: ContextoDeEmpresa,
  d: { proveedorId: string; banco: string; tipoNumero: string; ultimos4: string },
): Promise<Array<{ id: string; numeroCifrado: string; estado: string }>> {
  return tx
    .select({ id: a.id, numeroCifrado: a.numeroCifrado, estado: a.estado })
    .from(a)
    .where(and(deEmpresa(ctx), eq(a.proveedorId, d.proveedorId), eq(a.banco, d.banco), eq(a.tipoNumero, d.tipoNumero), eq(a.ultimos4, d.ultimos4), ne(a.estado, 'inactiva')));
}

/** El número cifrado (y lo necesario para descifrarlo) de una cuenta. Solo lo pide `cuenta_proveedor_ver_numero` y la exportación de lotes. */
export async function numeroCifradoDe(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<Pick<CuentaDeProveedor, 'id' | 'numeroCifrado' | 'banco' | 'tipoNumero' | 'titular' | 'moneda'> | null> {
  const [f] = await tx
    .select({ id: a.id, numeroCifrado: a.numeroCifrado, banco: a.banco, tipoNumero: a.tipoNumero, titular: a.titular, moneda: a.moneda })
    .from(a)
    .where(and(deEmpresa(ctx), eq(a.id, id)));
  return f ?? null;
}

/** Varias cuentas por id con su número cifrado (para exportar un lote). */
export async function numerosCifradosDe(tx: Transaccion, ctx: ContextoDeEmpresa, ids: readonly string[]): Promise<Array<Pick<CuentaDeProveedor, 'id' | 'numeroCifrado' | 'banco' | 'tipoNumero' | 'titular' | 'moneda'>>> {
  if (ids.length === 0) return [];
  return tx
    .select({ id: a.id, numeroCifrado: a.numeroCifrado, banco: a.banco, tipoNumero: a.tipoNumero, titular: a.titular, moneda: a.moneda })
    .from(a)
    .where(and(deEmpresa(ctx), inArray(a.id, [...ids])));
}

/** `false` si la cuenta ya no estaba pendiente (otra persona la verificó o desactivó entre la lectura y el cambio). */
export async function marcarVerificada(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<boolean> {
  const filas = await tx
    .update(a)
    .set({ estado: 'verificada', verificadaPor: ctx.usuarioId, verificadaEn: sql`now()` })
    .where(and(deEmpresa(ctx), eq(a.id, id), eq(a.estado, 'pendiente')))
    .returning({ id: a.id });
  return filas.length === 1;
}

export async function marcarInactiva(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, motivo: string): Promise<boolean> {
  const filas = await tx
    .update(a)
    .set({ estado: 'inactiva', inactivadaPor: ctx.usuarioId, inactivadaEn: sql`now()`, motivoInactivacion: motivo })
    .where(and(deEmpresa(ctx), eq(a.id, id), ne(a.estado, 'inactiva')))
    .returning({ id: a.id });
  return filas.length === 1;
}

/** La cuenta, si todavía no está inactiva (la que otra reemplaza). */
export async function cuentaViva(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<CuentaConProveedor | null> {
  const [f] = await conProveedor(tx).where(and(deEmpresa(ctx), eq(a.id, id), isNull(a.inactivadaEn)));
  return f ? sinInstante(f) : null;
}
