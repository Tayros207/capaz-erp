import { sql } from 'drizzle-orm';
import { bigint, boolean, check, date, foreignKey, index, integer, jsonb, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { clientes } from './core-maestros.js';
import { registro, registroCuentas, registroDeudas, registroMovimientos } from './registro.js';

// Pagos a proveedores dentro de Dinero (0051; docs/PLAN-PAGOS-EN-DINERO.md §4). Un pago es una orden de pago sobre una deuda
// `por_pagar` que ya existe: el dinero se mueve al marcarlo pagado, con el abono de siempre. Todo en céntimos enteros.
// Las listas de los `check` repiten las constantes de `@capaz/shared` (contratos/pagos.ts); una prueba las compara.

/**
 * Dónde se le paga a un proveedor. Nunca se edita: el número, el banco y el titular quedan como se anotaron (un disparador de la
 * 0051 lo impide); cambiar de cuenta es crear otra, que no sirve hasta que se verifica. El número viaja cifrado (AES-256-GCM).
 */
export const registroCuentasDeProveedor = registro.table(
  'cuentas_de_proveedor',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    proveedorId: uuid('proveedor_id').notNull(),
    banco: text('banco').notNull(),
    tipoNumero: text('tipo_numero').notNull(),
    numeroCifrado: text('numero_cifrado').notNull(),
    claveVersion: integer('clave_version').notNull(),
    ultimos4: text('ultimos4').notNull(),
    titular: text('titular').notNull(),
    moneda: text('moneda').notNull().default('PEN'),
    estado: text('estado').notNull().default('pendiente'),
    /** La cuenta a la que esta reemplaza: pasa a `inactiva` cuando esta se verifica. */
    reemplazaAId: uuid('reemplaza_a_id'),
    creadaPor: text('creada_por').notNull(),
    creadaEn: timestamp('creada_en', { withTimezone: true }).notNull().defaultNow(),
    verificadaPor: text('verificada_por'),
    verificadaEn: timestamp('verificada_en', { withTimezone: true }),
    inactivadaPor: text('inactivada_por'),
    inactivadaEn: timestamp('inactivada_en', { withTimezone: true }),
    motivoInactivacion: text('motivo_inactivacion'),
  },
  (t) => [
    unique('registro_cuentas_de_proveedor_empresa_id').on(t.tenantId, t.id),
    foreignKey({ name: 'cuentas_de_proveedor_proveedor_fk', columns: [t.tenantId, t.proveedorId], foreignColumns: [clientes.tenantId, clientes.id] }),
    foreignKey({ name: 'cuentas_de_proveedor_reemplaza_fk', columns: [t.tenantId, t.reemplazaAId], foreignColumns: [t.tenantId, t.id] }),
    check('cuenta_proveedor_banco', sql`${t.banco} IN ('bcp', 'interbank', 'bbva', 'scotiabank', 'nacion', 'yape', 'plin', 'otro')`),
    check('cuenta_proveedor_tipo_numero', sql`${t.tipoNumero} IN ('cuenta', 'cci', 'celular')`),
    check('cuenta_proveedor_moneda', sql`${t.moneda} IN ('PEN', 'USD')`),
    check('cuenta_proveedor_estado', sql`${t.estado} IN ('pendiente', 'verificada', 'inactiva')`),
    check('cuenta_proveedor_ultimos4', sql`${t.ultimos4} ~ '^[0-9]{4}$'`),
    check('cuenta_proveedor_titular', sql`length(${t.titular}) between 1 and 120`),
    check('cuenta_proveedor_verificacion', sql`${t.estado} <> 'verificada' or (${t.verificadaPor} is not null and ${t.verificadaEn} is not null)`),
    check('cuenta_proveedor_inactivacion', sql`(${t.estado} = 'inactiva') = (${t.inactivadaEn} is not null and ${t.inactivadaPor} is not null)`),
    check('cuenta_proveedor_motivo', sql`${t.motivoInactivacion} is null or length(${t.motivoInactivacion}) <= 300`),
    index('idx_registro_cuentas_de_proveedor_proveedor').on(t.tenantId, t.proveedorId, t.estado),
  ],
);

/** Un grupo de pagos aprobados que se paga junto. Lo arma y cierra el carril de lotes (P3); la tabla nace aquí. */
export const registroLotesDePago = registro.table(
  'lotes_de_pago',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    numero: integer('numero').notNull(),
    anio: integer('anio').notNull(),
    fecha: date('fecha', { mode: 'string' }).notNull(),
    estado: text('estado').notNull().default('armado'),
    moneda: text('moneda').notNull(),
    totalCentimos: bigint('total_centimos', { mode: 'number' }).notNull().default(0),
    /** De qué cuenta de Dinero sale el dinero al pagar (opcional: sin ella, la principal). */
    cuentaId: uuid('cuenta_id'),
    cuentaPagadoraAlias: text('cuenta_pagadora_alias'),
    cuentaPagadoraBanco: text('cuenta_pagadora_banco'),
    cuentaPagadoraUltimos4: text('cuenta_pagadora_ultimos4'),
    exportadoPor: text('exportado_por'),
    exportadoEn: timestamp('exportado_en', { withTimezone: true }),
    cerradoEn: timestamp('cerrado_en', { withTimezone: true }),
    anuladoPor: text('anulado_por'),
    anuladoEn: timestamp('anulado_en', { withTimezone: true }),
    motivoAnulacion: text('motivo_anulacion'),
    creadoPor: text('creado_por').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('registro_lotes_de_pago_empresa_id').on(t.tenantId, t.id),
    unique('registro_lotes_de_pago_numero').on(t.tenantId, t.anio, t.numero),
    foreignKey({ name: 'lotes_de_pago_cuenta_fk', columns: [t.tenantId, t.cuentaId], foreignColumns: [registroCuentas.tenantId, registroCuentas.id] }),
    check('lote_pago_estado', sql`${t.estado} IN ('armado', 'exportado', 'cerrado', 'anulado')`),
    check('lote_pago_moneda', sql`${t.moneda} IN ('PEN', 'USD')`),
    check('lote_pago_total', sql`${t.totalCentimos} >= 0`),
    check('lote_pago_exportacion', sql`(${t.exportadoEn} is null) = (${t.exportadoPor} is null)`),
    check('lote_pago_anulacion', sql`(${t.estado} = 'anulado') = (${t.anuladoEn} is not null)`),
    check('lote_pago_pagadora', sql`${t.cuentaPagadoraUltimos4} is null or ${t.cuentaPagadoraUltimos4} ~ '^[0-9]{1,4}$'`),
    index('idx_registro_lotes_de_pago_fecha').on(t.tenantId, t.estado, t.fecha.desc()),
  ],
);

/** Cada orden de pago sobre una deuda por pagar. Nunca se borra (disparador): se anula o se rechaza. */
export const registroPagos = registro.table(
  'pagos',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    numero: integer('numero').notNull(),
    anio: integer('anio').notNull(),
    deudaId: uuid('deuda_id').notNull(),
    /** Opcional hasta aprobar: desde `aprobado` debe estar y ser una cuenta verificada del mismo proveedor y moneda. */
    cuentaDestinoId: uuid('cuenta_destino_id'),
    montoCentimos: bigint('monto_centimos', { mode: 'number' }).notNull(),
    moneda: text('moneda').notNull().default('PEN'),
    concepto: text('concepto').notNull(),
    /** El día en que debe pagarse. */
    venceEn: date('vence_en', { mode: 'string' }).notNull(),
    estado: text('estado').notNull().default('pendiente'),
    /** Quiénes aprobaron en la ronda en curso. Editar el pago la vacía. */
    aprobadores: text('aprobadores').array().notNull().default(sql`'{}'::text[]`),
    /** Cuándo quedó aprobado del todo; con él se cuenta el tope por día. */
    aprobadoEn: timestamp('aprobado_en', { withTimezone: true }),
    loteId: uuid('lote_id'),
    movimientoId: uuid('movimiento_id'),
    pagadoPor: text('pagado_por'),
    pagadoEn: timestamp('pagado_en', { withTimezone: true }),
    rechazadoPor: text('rechazado_por'),
    rechazadoEn: timestamp('rechazado_en', { withTimezone: true }),
    motivoRechazo: text('motivo_rechazo'),
    anuladoPor: text('anulado_por'),
    anuladoEn: timestamp('anulado_en', { withTimezone: true }),
    motivoAnulacion: text('motivo_anulacion'),
    creadoPor: text('creado_por').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('registro_pagos_empresa_id').on(t.tenantId, t.id),
    unique('registro_pagos_numero').on(t.tenantId, t.anio, t.numero),
    foreignKey({ name: 'pagos_deuda_fk', columns: [t.tenantId, t.deudaId], foreignColumns: [registroDeudas.tenantId, registroDeudas.id] }),
    foreignKey({ name: 'pagos_cuenta_destino_fk', columns: [t.tenantId, t.cuentaDestinoId], foreignColumns: [registroCuentasDeProveedor.tenantId, registroCuentasDeProveedor.id] }),
    foreignKey({ name: 'pagos_lote_fk', columns: [t.tenantId, t.loteId], foreignColumns: [registroLotesDePago.tenantId, registroLotesDePago.id] }),
    foreignKey({ name: 'pagos_movimiento_fk', columns: [t.tenantId, t.movimientoId], foreignColumns: [registroMovimientos.tenantId, registroMovimientos.id] }),
    check('pago_monto', sql`${t.montoCentimos} > 0`),
    check('pago_moneda', sql`${t.moneda} IN ('PEN', 'USD')`),
    check('pago_concepto', sql`length(${t.concepto}) between 1 and 200`),
    check('pago_estado', sql`${t.estado} IN ('pendiente', 'aprobado', 'en_lote', 'pagado', 'rechazado', 'anulado')`),
    check('pago_aprobadores', sql`cardinality(${t.aprobadores}) <= 5`),
    check('pago_cuenta_para_aprobar', sql`${t.estado} NOT IN ('aprobado', 'en_lote', 'pagado') or ${t.cuentaDestinoId} is not null`),
    check('pago_aprobacion', sql`(${t.estado} IN ('aprobado', 'en_lote', 'pagado')) = (${t.aprobadoEn} is not null)`),
    check('pago_lote', sql`(${t.estado} IN ('en_lote', 'pagado')) = (${t.loteId} is not null)`),
    check('pago_pagado', sql`(${t.estado} = 'pagado') = (${t.movimientoId} is not null and ${t.pagadoEn} is not null and ${t.pagadoPor} is not null)`),
    check('pago_rechazo', sql`${t.estado} <> 'rechazado' or (${t.motivoRechazo} is not null and ${t.rechazadoEn} is not null and ${t.rechazadoPor} is not null)`),
    check('pago_anulacion', sql`(${t.estado} = 'anulado') = (${t.anuladoEn} is not null and ${t.anuladoPor} is not null and ${t.motivoAnulacion} is not null)`),
    uniqueIndex('uq_registro_pagos_movimiento').on(t.tenantId, t.movimientoId).where(sql`${t.movimientoId} is not null`),
    index('idx_registro_pagos_estado').on(t.tenantId, t.estado, t.venceEn),
    index('idx_registro_pagos_deuda').on(t.tenantId, t.deudaId, t.estado),
    index('idx_registro_pagos_lote').on(t.tenantId, t.loteId).where(sql`${t.loteId} is not null`),
    index('idx_registro_pagos_aprobado').on(t.tenantId, t.moneda, t.aprobadoEn).where(sql`${t.aprobadoEn} is not null`),
    index('idx_registro_pagos_creado').on(t.tenantId, t.creadoEn.desc(), t.id.desc()),
  ],
);

/**
 * Historial que nadie edita (D11): quién, cuándo, de qué estado a cuál y por qué. Lo escriben en la misma transacción que
 * el cambio. Guarda también los hechos de las cuentas de proveedor (incluido quién vio un número) y de la configuración.
 */
export const registroPagoEventos = registro.table(
  'pago_eventos',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    /** De qué trata el hecho: define cuál de los tres identificadores lleva. `config` no lleva ninguno. */
    entidad: text('entidad').notNull(),
    pagoId: uuid('pago_id'),
    loteId: uuid('lote_id'),
    cuentaId: uuid('cuenta_id'),
    accion: text('accion').notNull(),
    estadoAnterior: text('estado_anterior'),
    estadoNuevo: text('estado_nuevo'),
    usuarioId: text('usuario_id').notNull(),
    motivo: text('motivo'),
    /** Lo que cambió, solo con datos que pueden verse (nunca un número de cuenta). */
    datos: jsonb('datos').notNull().default(sql`'{}'::jsonb`),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: 'pago_eventos_pago_fk', columns: [t.tenantId, t.pagoId], foreignColumns: [registroPagos.tenantId, registroPagos.id] }),
    foreignKey({ name: 'pago_eventos_lote_fk', columns: [t.tenantId, t.loteId], foreignColumns: [registroLotesDePago.tenantId, registroLotesDePago.id] }),
    foreignKey({ name: 'pago_eventos_cuenta_fk', columns: [t.tenantId, t.cuentaId], foreignColumns: [registroCuentasDeProveedor.tenantId, registroCuentasDeProveedor.id] }),
    check('pago_evento_entidad', sql`${t.entidad} IN ('pago', 'lote', 'cuenta', 'config')`),
    check(
      'pago_evento_referencia',
      sql`(${t.entidad} = 'pago' and ${t.pagoId} is not null and ${t.cuentaId} is null) or (${t.entidad} = 'lote' and ${t.loteId} is not null and ${t.cuentaId} is null and ${t.pagoId} is null) or (${t.entidad} = 'cuenta' and ${t.cuentaId} is not null and ${t.pagoId} is null and ${t.loteId} is null) or (${t.entidad} = 'config' and ${t.pagoId} is null and ${t.loteId} is null and ${t.cuentaId} is null)`,
    ),
    check(
      'pago_evento_accion',
      sql`${t.accion} IN ('programado', 'editado', 'primera_aprobacion', 'aprobado', 'rechazado', 'anulado', 'en_lote', 'sacado_del_lote', 'exportado', 'pagado', 'fallo', 'comprobante', 'lote_armado', 'lote_anulado', 'lote_cerrado', 'cuenta_creada', 'cuenta_verificada', 'cuenta_desactivada', 'numero_visto', 'config_cambiada')`,
    ),
    check('pago_evento_motivo', sql`${t.motivo} is null or length(${t.motivo}) <= 300`),
    index('idx_registro_pago_eventos_pago').on(t.tenantId, t.pagoId, t.creadoEn.desc()).where(sql`${t.pagoId} is not null`),
    index('idx_registro_pago_eventos_lote').on(t.tenantId, t.loteId, t.creadoEn.desc()).where(sql`${t.loteId} is not null`),
    index('idx_registro_pago_eventos_cuenta').on(t.tenantId, t.cuentaId, t.creadoEn.desc()).where(sql`${t.cuentaId} is not null`),
    index('idx_registro_pago_eventos_creado').on(t.tenantId, t.creadoEn.desc(), t.id.desc()),
  ],
);

/**
 * Factura y comprobante de pago de un pago. El archivo viaja como `data:` (png, jpeg, webp o pdf; hasta 150 000 caracteres),
 * igual que el logo de la empresa: no hay almacenamiento externo. No se editan: si se subió mal, se sube otro.
 */
export const registroPagoComprobantes = registro.table(
  'pago_comprobantes',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    pagoId: uuid('pago_id').notNull(),
    tipo: text('tipo').notNull(),
    numeroDeOperacion: text('numero_de_operacion'),
    archivoDataUrl: text('archivo_data_url'),
    archivoNombre: text('archivo_nombre'),
    subidoPor: text('subido_por').notNull(),
    subidoEn: timestamp('subido_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: 'pago_comprobantes_pago_fk', columns: [t.tenantId, t.pagoId], foreignColumns: [registroPagos.tenantId, registroPagos.id] }),
    check('pago_comprobante_tipo', sql`${t.tipo} IN ('factura', 'comprobante')`),
    check('pago_comprobante_contenido', sql`${t.numeroDeOperacion} is not null or ${t.archivoDataUrl} is not null`),
    check('pago_comprobante_operacion', sql`${t.numeroDeOperacion} is null or length(${t.numeroDeOperacion}) between 1 and 60`),
    check('pago_comprobante_largo', sql`${t.archivoDataUrl} is null or length(${t.archivoDataUrl}) <= 150000`),
    check('pago_comprobante_formato', sql`${t.archivoDataUrl} is null or ${t.archivoDataUrl} ~ '^data:(image/(png|jpeg|webp)|application/pdf);base64,[A-Za-z0-9+/]+=*$'`),
    check('pago_comprobante_archivo', sql`(${t.archivoDataUrl} is null) = (${t.archivoNombre} is null)`),
    check('pago_comprobante_nombre', sql`${t.archivoNombre} is null or length(${t.archivoNombre}) between 1 and 120`),
    index('idx_registro_pago_comprobantes_pago').on(t.tenantId, t.pagoId, t.subidoEn.desc()),
  ],
);

/**
 * Límites y reglas por empresa y moneda (D7): máximo por pago, máximo por día y desde qué monto se pide segunda aprobación.
 * El modo de un solo usuario y los horarios valen para toda la empresa: viajan iguales en las filas de cada moneda.
 * La fila se crea sola la primera vez que se escribe, con los valores iniciales del plan.
 */
export const registroConfigDePagos = registro.table(
  'config_de_pagos',
  {
    tenantId: text('tenant_id').notNull(),
    moneda: text('moneda').notNull(),
    maxPorPagoCentimos: bigint('max_por_pago_centimos', { mode: 'number' }).notNull(),
    maxPorDiaCentimos: bigint('max_por_dia_centimos', { mode: 'number' }).notNull(),
    segundaAprobacionDesdeCentimos: bigint('segunda_aprobacion_desde_centimos', { mode: 'number' }).notNull(),
    unSoloUsuario: boolean('un_solo_usuario').notNull().default(false),
    horarios: text('horarios'),
    actualizadoPor: text('actualizado_por'),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'config_de_pagos_pkey', columns: [t.tenantId, t.moneda] }),
    check('config_pagos_moneda', sql`${t.moneda} IN ('PEN', 'USD')`),
    check('config_pagos_tope_por_pago', sql`${t.maxPorPagoCentimos} between 1 and 100000000000`),
    check('config_pagos_tope_por_dia', sql`${t.maxPorDiaCentimos} between ${t.maxPorPagoCentimos} and 100000000000`),
    check('config_pagos_segunda', sql`${t.segundaAprobacionDesdeCentimos} between 1 and 100000000000`),
    check('config_pagos_horarios', sql`${t.horarios} is null or length(${t.horarios}) <= 200`),
  ],
);
