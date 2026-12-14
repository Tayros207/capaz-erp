import { and, eq, isNull, sql, type SQL } from 'drizzle-orm';
import type { EstadoDePrecioDeProveedor } from '@capaz/shared';
import { preciosProveedor } from '../../../db/esquema/core-precios-proveedor.js';
import { productos } from '../../../db/esquema/core-maestros.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';

// Repositorio de los precios por proveedor. Recibe la transacción de `conEmpresa`; RLS aísla por empresa.

export type PrecioGuardado = typeof preciosProveedor.$inferSelect;
export type NuevoPrecio = Omit<typeof preciosProveedor.$inferInsert, 'id' | 'tenantId' | 'creadoPor' | 'creadoEn' | 'anuladoEn' | 'anuladoPor'>;

/** Fila de la consulta: el precio con los nombres de producto y proveedor y su estado al día de hoy. */
export type PrecioConNombres = Record<string, unknown> & {
  id: string;
  producto_id: string;
  producto_nombre: string;
  producto_tipo: 'producto' | 'servicio';
  producto_unidad: string;
  proveedor_id: string;
  proveedor_nombre: string;
  codigo_proveedor: string | null;
  descripcion_proveedor: string | null;
  presentacion: string;
  contenido_milesimas: string;
  cantidad_minima_milesimas: string;
  precio_milesimas: string;
  moneda: 'PEN' | 'USD' | 'EUR';
  incluye_igv: boolean;
  vigente_desde: string;
  nota: string | null;
  estado: EstadoDePrecioDeProveedor;
  anulado_en: string | null;
  creado_en: string;
};

export type FiltrosDePrecios = {
  hoy: string;
  id?: string;
  productoId?: string;
  proveedorId?: string;
  palabras?: readonly string[];
  incluirHistorial: boolean;
  limite: number;
};

const escaparLike = (t: string): string => t.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Cada palabra debe estar en el producto, el proveedor, la descripción del proveedor o su código. */
const conPalabra = (palabra: string): SQL => {
  const patron = `%${escaparLike(palabra)}%`;
  return sql`(pr.nombre_normalizado like ${patron} or cl.nombre_normalizado like ${patron}
    or p.descripcion_proveedor ilike ${patron} or p.codigo_proveedor ilike ${patron})`;
};

/**
 * El estado se calcula sobre todo el historial de cada precio (producto, proveedor, presentación y escala) y recién
 * después se filtra. Dentro de un producto salen primero los comparables (misma moneda e IGV) del más barato por
 * unidad al más caro.
 */
export async function consultarPrecios(tx: Transaccion, ctx: ContextoDeEmpresa, f: FiltrosDePrecios): Promise<PrecioConNombres[]> {
  const propios = [sql`tenant_id = ${ctx.empresaId}`];
  if (f.productoId) propios.push(sql`producto_id = ${f.productoId}`);
  if (f.proveedorId) propios.push(sql`proveedor_id = ${f.proveedorId}`);
  const visibles: SQL[] = [sql`true`];
  if (f.id) visibles.push(sql`p.id = ${f.id}`);
  if (!f.incluirHistorial) visibles.push(sql`p.estado in ('vigente', 'programado')`);
  // Los de un producto archivado solo se ven entrando a ese producto.
  if (!f.productoId && !f.id) visibles.push(sql`pr.archivado_en is null`);
  visibles.push(...(f.palabras ?? []).map(conPalabra));

  const r = await tx.execute<PrecioConNombres>(sql`
    with p as (
      select t.*,
        case
          when anulado_en is not null then 'anulado'
          when vigente_desde > ${f.hoy}::date then 'programado'
          when row_number() over (
            partition by producto_id, proveedor_id, presentacion, contenido_milesimas, cantidad_minima_milesimas,
              (anulado_en is null and vigente_desde <= ${f.hoy}::date)
            order by vigente_desde desc, creado_en desc, id desc) = 1 then 'vigente'
          else 'anterior'
        end as estado
      from core.precios_proveedor t
      where ${sql.join(propios, sql` and `)}
    )
    select p.id, p.producto_id, pr.nombre as producto_nombre, pr.tipo as producto_tipo, pr.unidad as producto_unidad,
      p.proveedor_id, cl.nombre as proveedor_nombre, p.codigo_proveedor, p.descripcion_proveedor, p.presentacion,
      p.contenido_milesimas, p.cantidad_minima_milesimas, p.precio_milesimas, p.moneda, p.incluye_igv,
      p.vigente_desde::text as vigente_desde, p.nota, p.estado, p.anulado_en, p.creado_en
    from p
    join core.productos pr on pr.tenant_id = p.tenant_id and pr.id = p.producto_id
    join core.clientes cl on cl.tenant_id = p.tenant_id and cl.id = p.proveedor_id
    where ${sql.join(visibles, sql` and `)}
    order by pr.nombre_normalizado, pr.id, p.moneda, p.incluye_igv desc,
      p.precio_milesimas::numeric / p.contenido_milesimas, cl.nombre_normalizado, p.vigente_desde desc, p.creado_en desc, p.id
    limit ${f.limite}`);
  return r.rows;
}

/** Bloquea el producto: dos anotaciones a la vez sobre el mismo se ponen en fila. */
export async function bloquearProducto(tx: Transaccion, ctx: ContextoDeEmpresa, id: string) {
  const [fila] = await tx
    .select({ id: productos.id, nombre: productos.nombre, unidad: productos.unidad, archivadoEn: productos.archivadoEn })
    .from(productos)
    .where(and(eq(productos.tenantId, ctx.empresaId), eq(productos.id, id)))
    .for('no key update');
  return fila ?? null;
}

/** El precio sin anular del mismo proveedor, presentación, escala y día, si ya se anotó. */
export async function precioDelDia(tx: Transaccion, ctx: ContextoDeEmpresa, d: NuevoPrecio): Promise<PrecioGuardado | null> {
  const c = preciosProveedor;
  const [fila] = await tx
    .select()
    .from(c)
    .where(
      and(
        eq(c.tenantId, ctx.empresaId),
        eq(c.productoId, d.productoId),
        eq(c.proveedorId, d.proveedorId),
        eq(c.presentacion, d.presentacion),
        eq(c.contenidoMilesimas, d.contenidoMilesimas!),
        eq(c.cantidadMinimaMilesimas, d.cantidadMinimaMilesimas!),
        eq(c.vigenteDesde, d.vigenteDesde),
        isNull(c.anuladoEn),
      ),
    );
  return fila ?? null;
}

export async function insertarPrecio(tx: Transaccion, ctx: ContextoDeEmpresa, d: NuevoPrecio): Promise<string> {
  const [fila] = await tx
    .insert(preciosProveedor)
    .values({ ...d, tenantId: ctx.empresaId, creadoPor: ctx.usuarioId })
    .returning({ id: preciosProveedor.id });
  return fila!.id;
}

/** Anula una vez: si ya estaba anulado conserva quién y cuándo. `false`: no existe. */
export async function anularPrecio(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<boolean> {
  const c = preciosProveedor;
  const filas = await tx
    .update(c)
    .set({ anuladoEn: sql`coalesce(${c.anuladoEn}, now())`, anuladoPor: sql`coalesce(${c.anuladoPor}, ${ctx.usuarioId})` })
    .where(and(eq(c.tenantId, ctx.empresaId), eq(c.id, id)))
    .returning({ id: c.id });
  return filas.length > 0;
}

/**
 * Al fusionar dos contactos, los precios del repetido pasan al que se conserva. Si ambos tenían el mismo precio
 * anotado el mismo día, el del repetido queda anulado (con el que se conserva no cabrían dos).
 */
export async function moverPreciosDeProveedor(tx: Transaccion, ctx: ContextoDeEmpresa, origenId: string, destinoId: string): Promise<number> {
  await tx.execute(sql`
    update core.precios_proveedor o set anulado_en = now(), anulado_por = ${ctx.usuarioId}
    where o.tenant_id = ${ctx.empresaId} and o.proveedor_id = ${origenId} and o.anulado_en is null
      and exists (
        select 1 from core.precios_proveedor d
        where d.tenant_id = o.tenant_id and d.proveedor_id = ${destinoId} and d.anulado_en is null
          and d.producto_id = o.producto_id and d.presentacion = o.presentacion and d.contenido_milesimas = o.contenido_milesimas
          and d.cantidad_minima_milesimas = o.cantidad_minima_milesimas and d.vigente_desde = o.vigente_desde)`);
  const r = await tx.execute(sql`update core.precios_proveedor set proveedor_id = ${destinoId} where tenant_id = ${ctx.empresaId} and proveedor_id = ${origenId}`);
  return r.rowCount ?? 0;
}
