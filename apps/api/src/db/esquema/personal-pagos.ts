import { sql } from 'drizzle-orm';
import { bigint, check, date, foreignKey, index, integer, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { personal, personalAdelantos, personalColaboradores } from './personal.js';

// Personal · pagos al personal (0055). Especificación: docs/PLAN-PAGOS-DE-PERSONAL.md. Cuenta interna, no planilla.
// Lo que gana y lo que se le paga a cada persona es dato sensible: nunca en eventos (con nombre) ni en auditoría (con montos).

/** Cuánto gana una persona por período y cada cuánto se le paga. Uno vigente; cambiarlo cierra el anterior (historial de aumentos). */
export const personalAcuerdosDePago = personal.table(
  'acuerdos_de_pago',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    colaboradorId: uuid('colaborador_id').notNull(),
    periodo: text('periodo').notNull(),
    montoCentimos: bigint('monto_centimos', { mode: 'number' }).notNull(),
    medioHabitual: text('medio_habitual').notNull().default('efectivo'),
    /** Cuánto dice el dueño que descuenta por cada falta (0056). Nulo: el sistema no sugiere nada. */
    porFaltaCentimos: bigint('por_falta_centimos', { mode: 'number' }),
    vigenteDesde: date('vigente_desde', { mode: 'string' }).notNull(),
    cerradoEn: timestamp('cerrado_en', { withTimezone: true }),
    creadoPor: text('creado_por').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('personal_acuerdos_de_pago_empresa_id').on(t.tenantId, t.id),
    foreignKey({ name: 'acuerdos_de_pago_colaborador_fk', columns: [t.tenantId, t.colaboradorId], foreignColumns: [personalColaboradores.tenantId, personalColaboradores.id] }),
    check('acuerdo_periodo', sql`${t.periodo} IN ('semanal', 'quincenal', 'mensual')`),
    check('acuerdo_monto', sql`${t.montoCentimos} > 0`),
    check('acuerdo_por_falta', sql`${t.porFaltaCentimos} is null or ${t.porFaltaCentimos} > 0`),
    check('acuerdo_medio', sql`${t.medioHabitual} IN ('efectivo', 'transferencia', 'yape', 'plin', 'otro')`),
    uniqueIndex('uq_personal_acuerdos_de_pago_vigente').on(t.tenantId, t.colaboradorId).where(sql`${t.cerradoEn} is null`),
    index('idx_personal_acuerdos_de_pago_colaborador').on(t.tenantId, t.colaboradorId, t.creadoEn.desc()),
  ],
);

/**
 * Un pago a una persona por un período. Solo inserción: la base únicamente deja cambiar las columnas de pago y de
 * anulación. Corregir = anular (o descartar, si aún no se pagó) y crear otro enlazado con `reemplaza_a`.
 * El número se toma al pagar: un pago descartado no gasta correlativo.
 */
export const personalPagos = personal.table(
  'pagos',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    numero: integer('numero'),
    anio: integer('anio'),
    colaboradorId: uuid('colaborador_id').notNull(),
    periodoDesde: date('periodo_desde', { mode: 'string' }).notNull(),
    periodoHasta: date('periodo_hasta', { mode: 'string' }).notNull(),
    baseCentimos: bigint('base_centimos', { mode: 'number' }).notNull(),
    extrasCentimos: bigint('extras_centimos', { mode: 'number' }).notNull().default(0),
    descuentosCentimos: bigint('descuentos_centimos', { mode: 'number' }).notNull().default(0),
    aPagarCentimos: bigint('a_pagar_centimos', { mode: 'number' }).notNull(),
    estado: text('estado').notNull().default('pendiente'),
    pagadoEl: date('pagado_el', { mode: 'string' }),
    medioDePago: text('medio_de_pago'),
    numeroDeOperacion: text('numero_de_operacion'),
    pagadoPor: text('pagado_por'),
    pagadoEn: timestamp('pagado_en', { withTimezone: true }),
    nota: text('nota'),
    reemplazaA: uuid('reemplaza_a'),
    /** `periodo`: el pago de un período. `suelto` (0056): un pago aparte (un bono, lo último de quien se va), con su motivo en `nota`. */
    tipo: text('tipo').notNull().default('periodo'),
    anuladoEn: timestamp('anulado_en', { withTimezone: true }),
    anuladoPor: text('anulado_por'),
    motivoAnulacion: text('motivo_anulacion'),
    creadoPor: text('creado_por').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('personal_pagos_empresa_id').on(t.tenantId, t.id),
    unique('personal_pagos_numero').on(t.tenantId, t.anio, t.numero),
    foreignKey({ name: 'pagos_colaborador_fk', columns: [t.tenantId, t.colaboradorId], foreignColumns: [personalColaboradores.tenantId, personalColaboradores.id] }),
    foreignKey({ name: 'pagos_reemplaza_fk', columns: [t.tenantId, t.reemplazaA], foreignColumns: [t.tenantId, t.id] }),
    check('pago_periodo', sql`${t.periodoHasta} >= ${t.periodoDesde}`),
    check('pago_montos', sql`${t.baseCentimos} >= 0 and ${t.extrasCentimos} >= 0 and ${t.descuentosCentimos} >= 0 and ${t.aPagarCentimos} >= 0`),
    check('pago_a_pagar', sql`${t.aPagarCentimos} = ${t.baseCentimos} + ${t.extrasCentimos} - ${t.descuentosCentimos}`),
    check('pago_estado', sql`${t.estado} IN ('pendiente', 'pagado', 'anulado')`),
    check('pago_medio', sql`${t.medioDePago} is null or ${t.medioDePago} IN ('efectivo', 'transferencia', 'yape', 'plin', 'otro')`),
    check('pago_numero', sql`(${t.numero} is null) = (${t.pagadoEn} is null) and (${t.numero} is null) = (${t.anio} is null)`),
    check('pago_pagado', sql`(${t.pagadoEn} is null) = (${t.pagadoEl} is null) and (${t.pagadoEn} is null) = (${t.medioDePago} is null) and (${t.pagadoEn} is null) = (${t.pagadoPor} is null)`),
    check('pago_estado_pagado', sql`${t.estado} <> 'pagado' or ${t.pagadoEn} is not null`),
    check('pago_estado_pendiente', sql`${t.estado} <> 'pendiente' or ${t.pagadoEn} is null`),
    check('pago_anulacion', sql`(${t.estado} = 'anulado') = (${t.anuladoEn} is not null)`),
    check('pago_tipo', sql`${t.tipo} IN ('periodo', 'suelto')`),
    check('pago_suelto', sql`${t.tipo} = 'periodo' or (${t.periodoDesde} = ${t.periodoHasta} and ${t.nota} is not null)`),
    uniqueIndex('uq_personal_pagos_periodo').on(t.tenantId, t.colaboradorId, t.periodoDesde, t.periodoHasta).where(sql`${t.estado} <> 'anulado' and ${t.tipo} = 'periodo'`),
    index('idx_personal_pagos_colaborador').on(t.tenantId, t.colaboradorId, t.periodoHasta.desc()),
    index('idx_personal_pagos_estado').on(t.tenantId, t.estado, t.periodoHasta.desc()),
    index('idx_personal_pagos_creado').on(t.tenantId, t.creadoEn.desc(), t.id.desc()),
  ],
);

/** Las líneas del pago: extras que suman y descuentos que restan. Se insertan con el pago y nunca se tocan. */
export const personalPagoConceptos = personal.table(
  'pago_conceptos',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    pagoId: uuid('pago_id').notNull(),
    orden: integer('orden').notNull(),
    tipo: text('tipo').notNull(),
    clase: text('clase').notNull(),
    montoCentimos: bigint('monto_centimos', { mode: 'number' }).notNull(),
    descripcion: text('descripcion'),
    adelantoId: uuid('adelanto_id'),
  },
  (t) => [
    unique('personal_pago_conceptos_orden').on(t.tenantId, t.pagoId, t.orden),
    foreignKey({ name: 'pago_conceptos_pago_fk', columns: [t.tenantId, t.pagoId], foreignColumns: [personalPagos.tenantId, personalPagos.id] }),
    foreignKey({ name: 'pago_conceptos_adelanto_fk', columns: [t.tenantId, t.adelantoId], foreignColumns: [personalAdelantos.tenantId, personalAdelantos.id] }),
    check('pago_concepto_orden', sql`${t.orden} >= 0 and ${t.orden} < 60`),
    check('pago_concepto_tipo', sql`${t.tipo} IN ('extra', 'descuento')`),
    check(
      'pago_concepto_clase',
      sql`(${t.tipo} = 'extra' and ${t.clase} IN ('bono', 'horas_extra', 'movilidad', 'otro_extra')) or (${t.tipo} = 'descuento' and ${t.clase} IN ('adelanto', 'falta', 'tardanza', 'dano', 'retencion', 'otro_descuento'))`,
    ),
    check('pago_concepto_monto', sql`${t.montoCentimos} > 0`),
    check('pago_concepto_descripcion', sql`${t.descripcion} is null or length(${t.descripcion}) between 1 and 200`),
    check('pago_concepto_adelanto', sql`(${t.clase} = 'adelanto') = (${t.adelantoId} is not null)`),
    index('idx_personal_pago_conceptos_adelanto').on(t.tenantId, t.adelantoId).where(sql`${t.adelantoId} is not null`),
  ],
);

/**
 * Lo que una persona devuelve de un adelanto, en efectivo o por otro medio, sin que pase por un pago (0056). Baja el saldo
 * del adelanto. No se edita ni se borra: se anula con su motivo.
 */
export const personalAdelantoDevoluciones = personal.table(
  'adelanto_devoluciones',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    adelantoId: uuid('adelanto_id').notNull(),
    montoCentimos: bigint('monto_centimos', { mode: 'number' }).notNull(),
    fecha: date('fecha').notNull(),
    medioDePago: text('medio_de_pago').notNull().default('efectivo'),
    nota: text('nota'),
    anuladoEn: timestamp('anulado_en', { withTimezone: true }),
    anuladoPor: text('anulado_por'),
    motivoAnulacion: text('motivo_anulacion'),
    creadoPor: text('creado_por').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('personal_adelanto_devoluciones_tenant_id').on(t.tenantId, t.id),
    foreignKey({ name: 'adelanto_devoluciones_adelanto_fk', columns: [t.tenantId, t.adelantoId], foreignColumns: [personalAdelantos.tenantId, personalAdelantos.id] }),
    check('devolucion_monto', sql`${t.montoCentimos} > 0`),
    check('devolucion_medio', sql`${t.medioDePago} IN ('efectivo', 'transferencia', 'yape', 'plin', 'otro')`),
    check('devolucion_nota', sql`${t.nota} is null or length(${t.nota}) between 1 and 300`),
    check('devolucion_anulacion', sql`(${t.anuladoEn} is null) = (${t.anuladoPor} is null) and (${t.anuladoEn} is null) = (${t.motivoAnulacion} is null)`),
    index('idx_personal_adelanto_devoluciones_adelanto').on(t.tenantId, t.adelantoId, t.creadoEn.desc()),
  ],
);

/**
 * La foto del comprobante de un pago (la captura del Yape o de la transferencia), como `data:` (0056), igual que los
 * comprobantes de Dinero: sin almacenamiento externo. No se edita: si se subió mal, se sube otra y vale la última.
 */
export const personalPagoComprobantes = personal.table(
  'pago_comprobantes',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    pagoId: uuid('pago_id').notNull(),
    archivoDataUrl: text('archivo_data_url').notNull(),
    archivoNombre: text('archivo_nombre').notNull(),
    subidoPor: text('subido_por').notNull(),
    subidoEn: timestamp('subido_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: 'personal_pago_comprobantes_pago_fk', columns: [t.tenantId, t.pagoId], foreignColumns: [personalPagos.tenantId, personalPagos.id] }),
    check('personal_pago_comprobante_largo', sql`length(${t.archivoDataUrl}) <= 150000`),
    check('personal_pago_comprobante_formato', sql`${t.archivoDataUrl} ~ '^data:(image/(png|jpeg|webp)|application/pdf);base64,[A-Za-z0-9+/]+=*$'`),
    check('personal_pago_comprobante_nombre', sql`length(${t.archivoNombre}) between 1 and 120`),
    index('idx_personal_pago_comprobantes_pago').on(t.tenantId, t.pagoId, t.subidoEn.desc()),
  ],
);
