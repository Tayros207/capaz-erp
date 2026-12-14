import { sql } from 'drizzle-orm';
import { bigint, boolean, check, date, foreignKey, index, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { core } from './core.js';
import { clientes, productos } from './core-maestros.js';

// Precios de compra por proveedor (0050; docs/PLAN-PRECIOS-DE-PROVEEDORES.md). Está en `core` porque lo usarán
// Compras y Cotizador, y un módulo no puede importar a otro. Un precio nuevo agrega una fila: no se editan ni se
// borran, solo se anulan.

export const preciosProveedor = core.table(
  'precios_proveedor',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    productoId: uuid('producto_id').notNull(),
    proveedorId: uuid('proveedor_id').notNull(),
    codigoProveedor: text('codigo_proveedor'),
    descripcionProveedor: text('descripcion_proveedor'),
    presentacion: text('presentacion').notNull(),
    contenidoMilesimas: bigint('contenido_milesimas', { mode: 'number' }).notNull().default(1000),
    cantidadMinimaMilesimas: bigint('cantidad_minima_milesimas', { mode: 'number' }).notNull().default(1000),
    precioMilesimas: bigint('precio_milesimas', { mode: 'number' }).notNull(),
    moneda: text('moneda').notNull().default('PEN'),
    incluyeIgv: boolean('incluye_igv').notNull().default(true),
    vigenteDesde: date('vigente_desde', { mode: 'string' }).notNull(),
    nota: text('nota'),
    creadoPor: text('creado_por').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    anuladoEn: timestamp('anulado_en', { withTimezone: true }),
    anuladoPor: text('anulado_por'),
  },
  (t) => [
    unique('precios_proveedor_empresa_id').on(t.tenantId, t.id),
    foreignKey({ name: 'precios_proveedor_producto_fk', columns: [t.tenantId, t.productoId], foreignColumns: [productos.tenantId, productos.id] }),
    foreignKey({ name: 'precios_proveedor_proveedor_fk', columns: [t.tenantId, t.proveedorId], foreignColumns: [clientes.tenantId, clientes.id] }),
    check('precio_proveedor_cantidades', sql`${t.contenidoMilesimas} > 0 and ${t.cantidadMinimaMilesimas} > 0`),
    check('precio_proveedor_precio', sql`${t.precioMilesimas} > 0`),
    check('precio_proveedor_moneda', sql`${t.moneda} IN ('PEN', 'USD', 'EUR')`),
    check('precio_proveedor_anulacion', sql`(${t.anuladoEn} is null) = (${t.anuladoPor} is null)`),
    // Un solo precio sin anular por producto, proveedor, presentación, escala y día.
    uniqueIndex('uq_precios_proveedor_dia')
      .on(t.tenantId, t.productoId, t.proveedorId, t.presentacion, t.contenidoMilesimas, t.cantidadMinimaMilesimas, t.vigenteDesde)
      .where(sql`${t.anuladoEn} is null`),
    index('idx_precios_proveedor_proveedor').on(t.tenantId, t.proveedorId),
  ],
);
