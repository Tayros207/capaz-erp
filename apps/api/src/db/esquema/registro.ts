import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { clientes, productos, sucursales } from './core-maestros.js';

// Módulo `registro` · Finanzas ligeras (fase 14, 0014). Especificación: docs/FICHAS-OLA-2.md §3.1.

export const registro = pgSchema('registro');

export const registroCuentas = registro.table(
  'cuentas',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    nombre: text('nombre').notNull(),
    nombreNormalizado: text('nombre_normalizado').notNull(),
    tipo: text('tipo').notNull(),
    sucursalId: uuid('sucursal_id'),
    esPrincipal: boolean('es_principal').notNull().default(false),
    saldoInicialCentimos: bigint('saldo_inicial_centimos', { mode: 'number' }).notNull().default(0),
    archivadoEn: timestamp('archivado_en', { withTimezone: true }),
    creadoPor: text('creado_por').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('registro_cuentas_empresa_id').on(t.tenantId, t.id),
    check('cuenta_tipo', sql`${t.tipo} IN ('caja', 'banco', 'billetera')`),
    foreignKey({ name: 'cuentas_sucursal_fk', columns: [t.tenantId, t.sucursalId], foreignColumns: [sucursales.tenantId, sucursales.id] }),
    uniqueIndex('uq_registro_cuentas_nombre').on(t.tenantId, t.nombreNormalizado).where(sql`${t.archivadoEn} is null`),
    uniqueIndex('uq_registro_cuentas_principal').on(t.tenantId).where(sql`${t.esPrincipal}`),
  ],
);

export const registroCategorias = registro.table(
  'categorias',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    nombre: text('nombre').notNull(),
    nombreNormalizado: text('nombre_normalizado').notNull(),
    tipo: text('tipo').notNull(),
    archivadoEn: timestamp('archivado_en', { withTimezone: true }),
    creadoPor: text('creado_por').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('registro_categorias_empresa_id').on(t.tenantId, t.id),
    check('categoria_tipo', sql`${t.tipo} IN ('ingreso', 'egreso')`),
    uniqueIndex('uq_registro_categorias_nombre').on(t.tenantId, t.tipo, t.nombreNormalizado).where(sql`${t.archivadoEn} is null`),
  ],
);

export const registroDeudas = registro.table(
  'deudas',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    numero: integer('numero').notNull(),
    anio: integer('anio').notNull(),
    tipo: text('tipo').notNull(),
    contactoId: uuid('contacto_id').notNull(),
    concepto: text('concepto').notNull(),
    totalCentimos: bigint('total_centimos', { mode: 'number' }).notNull(),
    abonadoCentimos: bigint('abonado_centimos', { mode: 'number' }).notNull().default(0),
    fecha: date('fecha', { mode: 'string' }).notNull(),
    venceEn: date('vence_en', { mode: 'string' }),
    estado: text('estado').notNull().default('pendiente'),
    origenTipo: text('origen_tipo'),
    origenId: text('origen_id'),
    sucursalId: uuid('sucursal_id'),
    notas: text('notas'),
    datosExtra: jsonb('datos_extra').notNull().default(sql`'{}'::jsonb`),
    anuladoEn: timestamp('anulado_en', { withTimezone: true }),
    anuladoPor: text('anulado_por'),
    motivoAnulacion: text('motivo_anulacion'),
    creadoPor: text('creado_por').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('registro_deudas_empresa_id').on(t.tenantId, t.id),
    unique('registro_deudas_numero').on(t.tenantId, t.tipo, t.anio, t.numero),
    foreignKey({ name: 'deudas_contacto_fk', columns: [t.tenantId, t.contactoId], foreignColumns: [clientes.tenantId, clientes.id] }),
    foreignKey({ name: 'deudas_sucursal_fk', columns: [t.tenantId, t.sucursalId], foreignColumns: [sucursales.tenantId, sucursales.id] }),
    check('deuda_tipo', sql`${t.tipo} IN ('por_cobrar', 'por_pagar')`),
    check('deuda_total', sql`${t.totalCentimos} > 0`),
    check('deuda_abonado', sql`${t.abonadoCentimos} >= 0 and ${t.abonadoCentimos} <= ${t.totalCentimos}`),
    check('deuda_vence', sql`${t.venceEn} is null or ${t.venceEn} >= ${t.fecha}`),
    check('deuda_estado', sql`${t.estado} IN ('pendiente', 'parcial', 'pagada', 'anulada')`),
    check('deuda_origen', sql`(${t.origenTipo} is null) = (${t.origenId} is null)`),
    check('deuda_anulacion', sql`(${t.estado} = 'anulada') = (${t.anuladoEn} is not null)`),
    check(
      'deuda_estado_y_abonado',
      sql`${t.estado} = 'anulada' or (${t.estado} = 'pendiente' and ${t.abonadoCentimos} = 0) or (${t.estado} = 'parcial' and ${t.abonadoCentimos} > 0 and ${t.abonadoCentimos} < ${t.totalCentimos}) or (${t.estado} = 'pagada' and ${t.abonadoCentimos} = ${t.totalCentimos})`,
    ),
    uniqueIndex('uq_registro_deudas_origen')
      .on(t.tenantId, t.origenTipo, t.origenId)
      .where(sql`${t.origenId} is not null and ${t.estado} <> 'anulada'`),
    index('idx_registro_deudas_vence').on(t.tenantId, t.tipo, t.estado, t.venceEn),
    index('idx_registro_deudas_contacto').on(t.tenantId, t.contactoId, t.estado),
    index('idx_registro_deudas_creador').on(t.tenantId, t.creadoPor, t.creadoEn.desc()),
  ],
);

/** Ajustes del total de una deuda: solo se agregan (inmutables). Total original + suma de ajustes = `deudas.total_centimos`. */
export const registroDeudaAjustes = registro.table(
  'deuda_ajustes',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    deudaId: uuid('deuda_id').notNull(),
    montoCentimos: bigint('monto_centimos', { mode: 'number' }).notNull(),
    totalAnteriorCentimos: bigint('total_anterior_centimos', { mode: 'number' }).notNull(),
    totalNuevoCentimos: bigint('total_nuevo_centimos', { mode: 'number' }).notNull(),
    aFavorCentimos: bigint('a_favor_centimos', { mode: 'number' }).notNull().default(0),
    motivoCodigo: text('motivo_codigo').notNull(),
    motivoTexto: text('motivo_texto'),
    origenRef: text('origen_ref'),
    creadoPor: text('creado_por').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: 'deuda_ajustes_deuda_fk', columns: [t.tenantId, t.deudaId], foreignColumns: [registroDeudas.tenantId, registroDeudas.id] }),
    check('ajuste_total_nuevo', sql`${t.totalNuevoCentimos} > 0`),
    check('ajuste_monto', sql`${t.montoCentimos} = ${t.totalNuevoCentimos} - ${t.totalAnteriorCentimos}`),
    check('ajuste_a_favor', sql`${t.aFavorCentimos} >= 0`),
    check('ajuste_motivo', sql`${t.motivoCodigo} IN ('igv', 'precio_acordado', 'cantidad', 'lineas', 'error_digitacion', 'otro')`),
    unique('uq_registro_deuda_ajustes_origen').on(t.tenantId, t.origenRef),
    index('idx_registro_deuda_ajustes_deuda').on(t.tenantId, t.deudaId, t.creadoEn.desc()),
  ],
);

/** Movimientos de dinero: inmutables salvo la anulación (permisos de columna, ADR-012). */
export const registroMovimientos = registro.table(
  'movimientos',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    numero: integer('numero').notNull(),
    anio: integer('anio').notNull(),
    tipo: text('tipo').notNull(),
    fecha: date('fecha', { mode: 'string' }).notNull(),
    montoCentimos: bigint('monto_centimos', { mode: 'number' }).notNull(),
    cuentaId: uuid('cuenta_id').notNull(),
    categoriaId: uuid('categoria_id'),
    contactoId: uuid('contacto_id'),
    medioDePago: text('medio_de_pago').notNull().default('efectivo'),
    descripcion: text('descripcion'),
    deudaId: uuid('deuda_id'),
    sucursalId: uuid('sucursal_id'),
    origen: text('origen').notNull().default('teclado'),
    origenRef: text('origen_ref'),
    estado: text('estado').notNull().default('activo'),
    anuladoEn: timestamp('anulado_en', { withTimezone: true }),
    anuladoPor: text('anulado_por'),
    motivoAnulacion: text('motivo_anulacion'),
    datosExtra: jsonb('datos_extra').notNull().default(sql`'{}'::jsonb`),
    creadoPor: text('creado_por').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('registro_movimientos_empresa_id').on(t.tenantId, t.id),
    unique('registro_movimientos_numero').on(t.tenantId, t.anio, t.numero),
    foreignKey({ name: 'movimientos_cuenta_fk', columns: [t.tenantId, t.cuentaId], foreignColumns: [registroCuentas.tenantId, registroCuentas.id] }),
    foreignKey({ name: 'movimientos_categoria_fk', columns: [t.tenantId, t.categoriaId], foreignColumns: [registroCategorias.tenantId, registroCategorias.id] }),
    foreignKey({ name: 'movimientos_contacto_fk', columns: [t.tenantId, t.contactoId], foreignColumns: [clientes.tenantId, clientes.id] }),
    foreignKey({ name: 'movimientos_deuda_fk', columns: [t.tenantId, t.deudaId], foreignColumns: [registroDeudas.tenantId, registroDeudas.id] }),
    foreignKey({ name: 'movimientos_sucursal_fk', columns: [t.tenantId, t.sucursalId], foreignColumns: [sucursales.tenantId, sucursales.id] }),
    check('movimiento_tipo', sql`${t.tipo} IN ('ingreso', 'egreso')`),
    check('movimiento_monto', sql`${t.montoCentimos} > 0`),
    check('movimiento_medio', sql`${t.medioDePago} IN ('efectivo', 'transferencia', 'yape', 'plin', 'tarjeta', 'otro')`),
    check('movimiento_origen', sql`${t.origen} IN ('teclado', 'voz', 'agente', 'regla', 'conector', 'importacion', 'modulo')`),
    check('movimiento_estado', sql`${t.estado} IN ('activo', 'anulado')`),
    check('movimiento_anulacion', sql`(${t.estado} = 'anulado') = (${t.anuladoEn} is not null)`),
    index('idx_registro_movimientos_fecha').on(t.tenantId, t.fecha.desc(), t.id.desc()),
    index('idx_registro_movimientos_cuenta').on(t.tenantId, t.cuentaId, t.fecha.desc()),
    index('idx_registro_movimientos_deuda').on(t.tenantId, t.deudaId).where(sql`${t.deudaId} is not null`),
    index('idx_registro_movimientos_contacto').on(t.tenantId, t.contactoId, t.fecha.desc()).where(sql`${t.contactoId} is not null`),
    index('idx_registro_movimientos_creador').on(t.tenantId, t.creadoPor, t.fecha.desc()),
  ],
);

/**
 * Productos de un movimiento (0038): detalle de cantidad y precio. Se insertan junto con el movimiento y nunca se tocan
 * (el movimiento es inmutable, ADR-012: corregir = anular y registrar otro con sus líneas copiadas o cambiadas).
 * Con líneas, `monto_centimos` del movimiento es la suma de `subtotal_centimos`.
 */
export const registroMovimientoLineas = registro.table(
  'movimiento_lineas',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    movimientoId: uuid('movimiento_id').notNull(),
    orden: integer('orden').notNull(),
    productoId: uuid('producto_id'),
    descripcion: text('descripcion').notNull(),
    unidad: text('unidad').notNull().default('unidad'),
    cantidadMilesimas: bigint('cantidad_milesimas', { mode: 'number' }).notNull(),
    precioUnitarioMilesimas: bigint('precio_unitario_milesimas', { mode: 'number' }).notNull(),
    subtotalCentimos: bigint('subtotal_centimos', { mode: 'number' }).notNull(),
  },
  (t) => [
    unique('registro_movimiento_lineas_orden').on(t.tenantId, t.movimientoId, t.orden),
    foreignKey({ name: 'movimiento_lineas_movimiento_fk', columns: [t.tenantId, t.movimientoId], foreignColumns: [registroMovimientos.tenantId, registroMovimientos.id] }),
    foreignKey({ name: 'movimiento_lineas_producto_fk', columns: [t.tenantId, t.productoId], foreignColumns: [productos.tenantId, productos.id] }),
    check('movimiento_linea_orden', sql`${t.orden} >= 0 and ${t.orden} < 50`),
    check('movimiento_linea_descripcion', sql`length(${t.descripcion}) between 1 and 300`),
    check('movimiento_linea_unidad', sql`length(${t.unidad}) between 1 and 20`),
    check('movimiento_linea_cantidad', sql`${t.cantidadMilesimas} > 0`),
    check('movimiento_linea_precio', sql`${t.precioUnitarioMilesimas} >= 0`),
    check('movimiento_linea_subtotal', sql`${t.subtotalCentimos} >= 0`),
  ],
);

// Cierre semanal (0037): foto inmutable de los saldos de las cuentas al sábado. Cuentas y movimientos van dentro del JSON.
export const registroCierres = registro.table(
  'cierres',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    desde: date('desde', { mode: 'string' }).notNull(),
    hasta: date('hasta', { mode: 'string' }).notNull(),
    saldos: jsonb('saldos').notNull(),
    notas: text('notas'),
    cerradoPor: text('cerrado_por').notNull(),
    cerradoEn: timestamp('cerrado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('registro_cierres_empresa_id').on(t.tenantId, t.id),
    unique('registro_cierres_semana').on(t.tenantId, t.desde, t.hasta),
    check('cierre_semana', sql`${t.hasta} = ${t.desde} + 5 and extract(isodow from ${t.desde}) = 1`),
    check('cierre_saldos', sql`jsonb_typeof(${t.saldos}) = 'array'`),
    check('cierre_notas', sql`${t.notas} is null or length(${t.notas}) <= 1000`),
    index('idx_registro_cierres_cerrado').on(t.tenantId, t.cerradoEn.desc()),
  ],
);

/**
 * Comprobantes de venta y de compra anotados a mano (0044): tipo, serie, número, fecha e importes del comprobante real.
 * Alimentan el borrador de declaración del contador. No emiten nada: el comprobante se hizo fuera de Capaz.
 * `origen_tipo`/`origen_id` apuntan al pedido o al egreso de donde se anotó, sin llave foránea (como las deudas).
 */
export const registroComprobantes = registro.table(
  'comprobantes',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    sentido: text('sentido').notNull(),
    tipo: text('tipo').notNull(),
    serie: text('serie').notNull(),
    numero: text('numero').notNull(),
    fechaEmision: date('fecha_emision', { mode: 'string' }).notNull(),
    fechaVencimiento: date('fecha_vencimiento', { mode: 'string' }),
    /** Mes en que se declara (`AAAA-MM`). Nulo = el mes de la emisión; solo se llena si se declara en otro (0046). */
    periodo: text('periodo'),
    contactoId: uuid('contacto_id'),
    baseCentimos: bigint('base_centimos', { mode: 'number' }).notNull(),
    igvCentimos: bigint('igv_centimos', { mode: 'number' }).notNull(),
    noGravadoCentimos: bigint('no_gravado_centimos', { mode: 'number' }).notNull().default(0),
    totalCentimos: bigint('total_centimos', { mode: 'number' }).notNull(),
    moneda: text('moneda').notNull().default('PEN'),
    tipoCambioMilesimas: bigint('tipo_cambio_milesimas', { mode: 'number' }),
    modificaTipo: text('modifica_tipo'),
    modificaSerie: text('modifica_serie'),
    modificaNumero: text('modifica_numero'),
    origenTipo: text('origen_tipo'),
    origenId: text('origen_id'),
    /** ¿La compra salió con el RUC de la empresa? Nulo = no se sabe (0057). */
    conRucDelComprador: boolean('con_ruc_del_comprador'),
    /** El primer comprobante de una cadena de correcciones (0057): corregir crea una fila nueva y sus enlaces (almacén, pago, deuda) no se pierden. Nulo = es el primero. */
    primeroId: uuid('primero_id'),
    notas: text('notas'),
    estado: text('estado').notNull().default('vigente'),
    anuladoPor: text('anulado_por'),
    anuladoEn: timestamp('anulado_en', { withTimezone: true }),
    motivoAnulacion: text('motivo_anulacion'),
    /** `error`: se anotó mal y desaparece del registro; `baja`: el comprobante existe y queda en cero. Nulo en los anulados antes de la 0045 (cuentan como baja). */
    anulacion: text('anulacion'),
    creadoPor: text('creado_por').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('registro_comprobantes_empresa_id').on(t.tenantId, t.id),
    foreignKey({ name: 'comprobantes_contacto_fk', columns: [t.tenantId, t.contactoId], foreignColumns: [clientes.tenantId, clientes.id] }),
    foreignKey({ name: 'comprobantes_primero_fk', columns: [t.tenantId, t.primeroId], foreignColumns: [t.tenantId, t.id] }),
    check('comprobante_sentido', sql`${t.sentido} in ('venta', 'compra')`),
    check('comprobante_tipo', sql`${t.tipo} in ('01', '03', '07', '08', '12', '14', '00')`),
    check('comprobante_serie', sql`length(${t.serie}) between 1 and 20`),
    check('comprobante_numero', sql`${t.numero} ~ '^[0-9]{1,20}$'`),
    check('comprobante_moneda', sql`${t.moneda} in ('PEN', 'USD', 'EUR')`),
    check('comprobante_tipo_cambio', sql`(${t.moneda} = 'PEN' and ${t.tipoCambioMilesimas} is null) or (${t.moneda} <> 'PEN' and (${t.tipoCambioMilesimas} is null or ${t.tipoCambioMilesimas} > 0))`),
    check('comprobante_importes', sql`${t.baseCentimos} >= 0 and ${t.igvCentimos} >= 0 and ${t.noGravadoCentimos} >= 0 and ${t.totalCentimos} >= 0`),
    check('comprobante_total', sql`${t.totalCentimos} = ${t.baseCentimos} + ${t.igvCentimos} + ${t.noGravadoCentimos}`),
    check('comprobante_vencimiento', sql`${t.fechaVencimiento} is null or ${t.fechaVencimiento} >= ${t.fechaEmision}`),
    check('comprobante_modifica', sql`${t.tipo} in ('07', '08') or (${t.modificaTipo} is null and ${t.modificaSerie} is null and ${t.modificaNumero} is null)`),
    check('comprobante_origen', sql`(${t.origenTipo} is null) = (${t.origenId} is null)`),
    check('comprobante_periodo', sql`${t.periodo} is null or (${t.periodo} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$' and ${t.periodo} >= to_char(${t.fechaEmision}, 'YYYY-MM'))`),
    check('comprobante_notas', sql`${t.notas} is null or length(${t.notas}) <= 500`),
    check('comprobante_estado', sql`${t.estado} in ('vigente', 'anulado')`),
    check('comprobante_clase_anulacion', sql`${t.anulacion} is null or (${t.estado} = 'anulado' and ${t.anulacion} in ('error', 'baja'))`),
    check('comprobante_anulacion', sql`(${t.estado} = 'vigente' and ${t.anuladoEn} is null and ${t.anuladoPor} is null) or (${t.estado} = 'anulado' and ${t.anuladoEn} is not null and ${t.anuladoPor} is not null)`),
    // Un mismo comprobante no se anota dos veces. En compras, el número lo pone el proveedor: se distingue por proveedor.
    uniqueIndex('uq_registro_comprobantes_numero')
      .on(t.tenantId, t.sentido, t.tipo, t.serie, t.numero, sql`coalesce(case when ${t.sentido} = 'compra' then ${t.contactoId} end, '00000000-0000-0000-0000-000000000000'::uuid)`)
      .where(sql`${t.estado} = 'vigente'`),
    // Una factura de Compras da un solo comprobante vigente (0047): anotada dos veces contaría su IGV dos veces.
    uniqueIndex('uq_registro_comprobantes_factura_de_proveedor')
      .on(t.tenantId, t.origenId)
      .where(sql`${t.estado} = 'vigente' and ${t.origenTipo} = 'factura_de_proveedor'`),
    index('idx_registro_comprobantes_periodo').on(t.tenantId, t.sentido, t.fechaEmision),
    index('idx_registro_comprobantes_origen').on(t.tenantId, t.origenTipo, t.origenId),
  ],
);

/**
 * Política fiscal de la empresa (0046), una fila por empresa: régimen, tasas, plazo para usar el crédito fiscal y las reglas
 * que reconocen el tipo de comprobante por su serie. Sin fila, rigen los valores de partida de `@capaz/shared`.
 */
export const registroPoliticaFiscal = registro.table(
  'politica_fiscal',
  {
    tenantId: text('tenant_id').notNull(),
    regimen: text('regimen').notNull().default('rmt'),
    /** Pago a cuenta de renta en milésimas de punto (1 % = 1000); nulo = el del régimen. */
    tasaDeRentaMilesimas: integer('tasa_renta_milesimas'),
    tasaIgvMilesimas: integer('tasa_igv_milesimas').notNull().default(18000),
    mesesParaUsarCredito: integer('meses_para_usar_credito').notNull().default(12),
    reglasDeSerie: jsonb('reglas_de_serie').notNull().default(sql`'[]'::jsonb`),
    actualizadoPor: text('actualizado_por'),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'politica_fiscal_pkey', columns: [t.tenantId] }),
    check('politica_fiscal_regimen', sql`${t.regimen} in ('nrus', 'rer', 'rmt', 'general')`),
    check('politica_fiscal_renta', sql`${t.tasaDeRentaMilesimas} is null or ${t.tasaDeRentaMilesimas} between 0 and 30000`),
    check('politica_fiscal_igv', sql`${t.tasaIgvMilesimas} between 0 and 30000`),
    check('politica_fiscal_meses', sql`${t.mesesParaUsarCredito} between 1 and 12`),
    check('politica_fiscal_reglas', sql`jsonb_typeof(${t.reglasDeSerie}) = 'array' and jsonb_array_length(${t.reglasDeSerie}) <= 30`),
  ],
);

/**
 * Constancias de cancelación (0048): la foto de una cuenta por cobrar pagada del todo, con sus pagos. No se editan: la base
 * las anula sola si después cambia lo abonado o el total (disparadores de la 0048). Una sola vigente por deuda.
 */
export const registroConstancias = registro.table(
  'constancias',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    numero: integer('numero').notNull(),
    anio: integer('anio').notNull(),
    deudaId: uuid('deuda_id').notNull(),
    clienteNombre: text('cliente_nombre').notNull(),
    clienteDocumento: text('cliente_documento'),
    concepto: text('concepto').notNull(),
    totalOriginalCentimos: bigint('total_original_centimos', { mode: 'number' }).notNull(),
    totalCentimos: bigint('total_centimos', { mode: 'number' }).notNull(),
    aFavorCentimos: bigint('a_favor_centimos', { mode: 'number' }).notNull().default(0),
    pagos: jsonb('pagos').notNull(),
    ajustes: jsonb('ajustes').notNull().default(sql`'[]'::jsonb`),
    /** Líneas y totales del pedido u orden que se pagó (0049). `null` = la cuenta no nació de un trabajo. */
    trabajo: jsonb('trabajo'),
    estado: text('estado').notNull().default('vigente'),
    anuladaEn: timestamp('anulada_en', { withTimezone: true }),
    anuladaPor: text('anulada_por'),
    motivoAnulacion: text('motivo_anulacion'),
    creadoPor: text('creado_por').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('registro_constancias_empresa_id').on(t.tenantId, t.id),
    unique('registro_constancias_numero').on(t.tenantId, t.anio, t.numero),
    foreignKey({ name: 'constancias_deuda_fk', columns: [t.tenantId, t.deudaId], foreignColumns: [registroDeudas.tenantId, registroDeudas.id] }),
    check('constancia_total', sql`${t.totalCentimos} > 0 and ${t.totalOriginalCentimos} > 0 and ${t.aFavorCentimos} >= 0`),
    check('constancia_pagos', sql`jsonb_typeof(${t.pagos}) = 'array' and jsonb_typeof(${t.ajustes}) = 'array'`),
    check('constancia_estado', sql`${t.estado} in ('vigente', 'anulada')`),
    check('constancia_trabajo', sql`${t.trabajo} is null or jsonb_typeof(${t.trabajo}) = 'object'`),
    check('constancia_anulacion', sql`(${t.estado} = 'anulada') = (${t.anuladaEn} is not null)`),
    uniqueIndex('uq_registro_constancias_vigente').on(t.tenantId, t.deudaId).where(sql`${t.estado} = 'vigente'`),
    index('idx_registro_constancias_deuda').on(t.tenantId, t.deudaId, t.creadoEn.desc()),
  ],
);
