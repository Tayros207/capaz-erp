import { sql } from 'drizzle-orm';
import { check, date, doublePrecision, foreignKey, index, jsonb, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';
import { core } from './core.js';

// Apuntes del tablero de trabajo (0052; docs/PLAN-TABLERO-DE-TRABAJO.md). Están en `core` porque se muestran junto a
// lo de varios módulos y un módulo no puede importar a otro. Un apunte no se borra: se archiva. Cada cambio deja una fila
// en `apunte_eventos`, que solo se agrega.
// Los topes (200, 2 000, 30, 20 pasos) repiten los de `@capaz/shared` (el esquema no importa el paquete).

export const apuntes = core.table(
  'apuntes',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    titulo: text('titulo').notNull(),
    detalle: text('detalle'),
    /** Día de la empresa. `null` = sin fecha. La fecha manda: no hay columna guardada (D1). */
    dia: date('dia', { mode: 'string' }),
    responsableId: text('responsable_id'),
    etiqueta: text('etiqueta'),
    /** Lista de `{ texto, hecho }`, hasta 20. */
    pasos: jsonb('pasos').notNull().default(sql`'[]'::jsonb`),
    /** A qué se refiere (pedido, cliente, deuda o pago). Sin llave foránea: el núcleo no conoce los módulos. */
    enlaceTipo: text('enlace_tipo'),
    enlaceId: text('enlace_id'),
    /** Orden dentro de su día. Un apunte entre dos vecinos toma el punto medio, sin renumerar los demás. */
    posicion: doublePrecision('posicion').notNull().default(0),
    /** Hoy solo `empresa`; el campo existe para restringir por persona o equipo sin cambiar la estructura (D6). */
    visibilidad: text('visibilidad').notNull().default('empresa'),
    hechoEn: timestamp('hecho_en', { withTimezone: true }),
    hechoPor: text('hecho_por'),
    archivadoEn: timestamp('archivado_en', { withTimezone: true }),
    archivadoPor: text('archivado_por'),
    creadoPor: text('creado_por').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('apuntes_empresa_id').on(t.tenantId, t.id),
    check('apunte_titulo', sql`length(${t.titulo}) between 1 and 200 and ${t.titulo} = btrim(${t.titulo})`),
    check('apunte_detalle', sql`${t.detalle} is null or (length(${t.detalle}) between 1 and 2000 and ${t.detalle} = btrim(${t.detalle}))`),
    check('apunte_etiqueta', sql`${t.etiqueta} is null or (length(${t.etiqueta}) between 1 and 30 and ${t.etiqueta} = btrim(${t.etiqueta}))`),
    check('apunte_dia', sql`${t.dia} is null or ${t.dia} between date '2000-01-01' and date '2100-12-31'`),
    // Hasta 20 pasos, cada uno `{ texto, hecho }` con el texto de 1 a 200 letras que no empieza con espacio. Contar los pasos que
    // cumplen y compararlos con el total (un `not exists` se saltaría los que hacen fallar la comparación).
    check(
      'apunte_pasos',
      sql`jsonb_typeof(${t.pasos}) = 'array' and jsonb_array_length(${t.pasos}) <= 20 and jsonb_array_length(${t.pasos}) = jsonb_array_length(jsonb_path_query_array(${t.pasos}, '$[*] ? (@.type() == "object" && @.texto.type() == "string" && @.hecho.type() == "boolean" && @.texto like_regex "^[^ ].{0,199}$" flag "s")'))`,
    ),
    check('apunte_enlace', sql`(${t.enlaceTipo} is null) = (${t.enlaceId} is null)`),
    check('apunte_enlace_tipo', sql`${t.enlaceTipo} is null or ${t.enlaceTipo} IN ('pedido', 'cliente', 'deuda', 'pago')`),
    check('apunte_enlace_id', sql`${t.enlaceId} is null or length(${t.enlaceId}) between 1 and 100`),
    // Menor que 1e12 deja fuera a NaN e infinito.
    check('apunte_posicion', sql`${t.posicion} > -1e12 and ${t.posicion} < 1e12`),
    check('apunte_visibilidad', sql`${t.visibilidad} IN ('empresa')`),
    check('apunte_hecho', sql`(${t.hechoEn} is null) = (${t.hechoPor} is null)`),
    check('apunte_archivado', sql`(${t.archivadoEn} is null) = (${t.archivadoPor} is null)`),
    index('idx_apuntes_dia').on(t.tenantId, t.dia, t.posicion).where(sql`${t.archivadoEn} is null`),
    index('idx_apuntes_responsable').on(t.tenantId, t.responsableId).where(sql`${t.archivadoEn} is null`),
  ],
);

/** Historial de un apunte: solo se agrega (como `ordenes.pedido_eventos`). */
export const apunteEventos = core.table(
  'apunte_eventos',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    apunteId: uuid('apunte_id').notNull(),
    accion: text('accion').notNull(),
    /** Solo en `movido` (y `creado`, con el día nuevo): el día antes y después. `null` = sin fecha. */
    diaAnterior: date('dia_anterior', { mode: 'string' }),
    diaNuevo: date('dia_nuevo', { mode: 'string' }),
    usuarioId: text('usuario_id').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: 'apunte_eventos_apunte_fk', columns: [t.tenantId, t.apunteId], foreignColumns: [apuntes.tenantId, apuntes.id] }),
    check('apunte_evento_accion', sql`${t.accion} IN ('creado', 'editado', 'movido', 'hecho', 'reabierto', 'archivado')`),
    index('idx_apunte_eventos_apunte').on(t.tenantId, t.apunteId, t.creadoEn.desc()),
  ],
);
