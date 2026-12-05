import { sql } from 'drizzle-orm';
import { boolean, check, foreignKey, index, integer, jsonb, smallint, text, timestamp, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { core } from './core.js';

// Módulo MCP: Capaz como cliente de servidores MCP remotos (Notion y otros), con cuenta POR PERSONA.
//
// La seguridad se agrega a mano al final de la migración 0043:
//  - `select core.aplicar_aislamiento('core.mcp_…', 'completo')` en las cinco tablas;
//  - en `mcp_cuentas` y `mcp_autorizaciones`, además, la política RESTRICTIVA `solo_propias` por `usuario_id`
//    (la misma receta que `core.agente_conversaciones`, migración 0039);
//  - ninguna se abre a `capaz_sistema`: la plataforma no lee credenciales, direcciones ni definiciones. Lo de quien
//    sale de la empresa se purga con la transacción de la aplicación, a nombre de esa persona (`modules/mcp/purga.ts`);
//  - disparadores: `actualizado_en`; la dirección, el origen y el emisor de un servidor no cambian; una definición que
//    cambia pierde su revisión; una autorización usada no se vuelve a usar.
// Un servidor no se borra, se apaga: las llaves foráneas impiden borrarlo mientras alguien tenga cuenta en él.
// Todo índice empieza por `tenant_id` y toda llave foránea entre tablas con `tenant_id` es compuesta (AGENTS.md, regla 5).

const ESTADO_SERVIDOR = sql.raw(`'activo', 'apagado'`);
const POLITICA_NUEVAS = sql.raw(`'escritura', 'apagada'`);
const CLASIFICACION = sql.raw(`'lectura', 'escritura'`);
const ESTADO_OPERACION = sql.raw(`'activa', 'apagada'`);
const ESTADO_CUENTA = sql.raw(`'pendiente', 'activa', 'reconectar', 'desactivada'`);

/**
 * Servidores que la empresa usa: uno de catálogo (`catalogo = 'notion'`; su URL y sus hosts salen del CÓDIGO, nunca de
 * aquí) o uno a medida que agregó un administrador por URL (`url`). Exactamente uno de los dos.
 */
export const mcpServidores = core.table(
  'mcp_servidores',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    catalogo: text('catalogo'),
    url: text('url'),
    /** Servidor a medida: el emisor OAuth que el administrador vio y aprobó al agregarlo. En catálogo manda el código. */
    emisor: text('emisor'),
    nombre: text('nombre').notNull(),
    estado: text('estado').notNull().default('activo'),
    /** Qué pasa con una operación que nadie clasificó: nunca lectura. A medida, apagadas hasta revisar. */
    operacionesNuevas: text('operaciones_nuevas').notNull().default('apagada'),
    creadoPor: text('creado_por').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('mcp_servidores_empresa_id').on(t.tenantId, t.id),
    uniqueIndex('uq_mcp_servidores_catalogo').on(t.tenantId, t.catalogo).where(sql`${t.catalogo} is not null`),
    uniqueIndex('uq_mcp_servidores_url').on(t.tenantId, t.url).where(sql`${t.url} is not null`),
    check('mcp_servidor_origen', sql`(${t.catalogo} is null) <> (${t.url} is null)`),
    check('mcp_servidor_emisor', sql`(${t.url} is null) = (${t.emisor} is null) and (${t.emisor} is null or length(${t.emisor}) <= 2000)`),
    // https lo exige el código (http solo con PERMITIR_DESTINOS_LOCALES, en pruebas); aquí solo la forma general.
    check('mcp_servidor_url', sql`${t.url} is null or (length(${t.url}) <= 2000 and ${t.url} ~ '^https?://')`),
    check('mcp_servidor_catalogo', sql`${t.catalogo} is null or ${t.catalogo} ~ '^[a-z][a-z0-9_-]{0,59}$'`),
    check('mcp_servidor_nombre', sql`length(${t.nombre}) between 1 and 80`),
    check('mcp_servidor_estado', sql`${t.estado} IN (${ESTADO_SERVIDOR})`),
    check('mcp_servidor_nuevas', sql`${t.operacionesNuevas} IN (${POLITICA_NUEVAS})`),
  ],
);

/**
 * Operaciones FIJADAS por servidor y empresa: la definición vista (nombre, textos, esquemas, anotaciones) y su hash.
 * Sin `revisada_por` es solo el primer hash visto (escritura). Lectura SOLO con revisión: lo garantiza la base.
 */
export const mcpOperaciones = core.table(
  'mcp_operaciones',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    servidorId: uuid('servidor_id').notNull(),
    nombre: text('nombre').notNull(),
    hashEsquema: text('hash_esquema').notNull(),
    /** La definición tal como la publicó el servidor al fijarla (contenido externo). Es la que se usa al llamar. */
    definicion: jsonb('definicion').notNull(),
    clasificacion: text('clasificacion').notNull().default('escritura'),
    estado: text('estado').notNull().default('activa'),
    revisadaPor: text('revisada_por'),
    revisadaEn: timestamp('revisada_en', { withTimezone: true }),
    /** El servidor publicó algo distinto de lo fijado: apagada, sin revisión, hasta que un administrador la revise. */
    cambiada: boolean('cambiada').notNull().default(false),
    /** Última vez que el servidor la listó. */
    vistaEn: timestamp('vista_en', { withTimezone: true }).notNull().defaultNow(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: 'mcp_operaciones_servidor_fk', columns: [t.tenantId, t.servidorId], foreignColumns: [mcpServidores.tenantId, mcpServidores.id] }),
    unique('mcp_operaciones_nombre').on(t.tenantId, t.servidorId, t.nombre),
    check('mcp_operacion_nombre', sql`${t.nombre} ~ '^[A-Za-z0-9_.-]{1,128}$'`),
    check('mcp_operacion_hash', sql`${t.hashEsquema} ~ '^[0-9a-f]{64}$'`),
    check('mcp_operacion_clasificacion', sql`${t.clasificacion} IN (${CLASIFICACION})`),
    check('mcp_operacion_estado', sql`${t.estado} IN (${ESTADO_OPERACION})`),
    check('mcp_operacion_lectura_revisada', sql`${t.clasificacion} <> 'lectura' or ${t.revisadaPor} is not null`),
    check('mcp_operacion_revision', sql`(${t.revisadaPor} is null) = (${t.revisadaEn} is null)`),
    check('mcp_operacion_cambiada', sql`not ${t.cambiada} or (${t.revisadaPor} is null and ${t.estado} = 'apagada')`),
    check('mcp_operacion_definicion', sql`jsonb_typeof(${t.definicion}) = 'object' and octet_length(${t.definicion}::text) <= 200000`),
  ],
);

/** Capaz registrado como cliente OAuth ante un emisor (CIMD o registro dinámico). Reusar evita dejar conexiones huérfanas. */
export const mcpRegistros = core.table(
  'mcp_registros',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    servidorId: uuid('servidor_id').notNull(),
    emisor: text('emisor').notNull(),
    redirectUri: text('redirect_uri').notNull(),
    origen: text('origen').notNull(),
    /** `RegistroDeCliente` cifrado (puede traer `client_secret`), con `aadDeRegistro`. */
    registroCifrado: text('registro_cifrado').notNull(),
    claveVersion: smallint('clave_version').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ name: 'mcp_registros_servidor_fk', columns: [t.tenantId, t.servidorId], foreignColumns: [mcpServidores.tenantId, mcpServidores.id] }),
    unique('mcp_registros_emisor').on(t.tenantId, t.servidorId, t.emisor, t.redirectUri),
    check('mcp_registro_origen', sql`${t.origen} IN ('cimd', 'dinamico')`),
  ],
);

/**
 * La cuenta de UNA persona en un servidor. Privada: solo su dueña la ve (política `solo_propias`). Las credenciales
 * (`CredencialesMcp`) van cifradas con `aadDeCuenta`; `version_credencial` sube en cada refresco (candado optimista
 * además del `for update`).
 */
export const mcpCuentas = core.table(
  'mcp_cuentas',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    usuarioId: text('usuario_id').notNull(),
    servidorId: uuid('servidor_id').notNull(),
    estado: text('estado').notNull().default('pendiente'),
    emisor: text('emisor'),
    alcance: text('alcance'),
    credencialesCifradas: text('credenciales_cifradas'),
    claveVersion: smallint('clave_version'),
    versionCredencial: integer('version_credencial').notNull().default(0),
    accesoExpiraEn: timestamp('acceso_expira_en', { withTimezone: true }),
    refrescadoEn: timestamp('refrescado_en', { withTimezone: true }),
    ultimoUsoEn: timestamp('ultimo_uso_en', { withTimezone: true }),
    /**
     * Escrituras enviadas al servidor. Sube, en su propia transacción, justo antes de enviar: entra en la huella de la
     * confirmación, así una confirmación nunca sirve para dos envíos aunque el primero haya terminado en error.
     */
    escriturasEnviadas: integer('escrituras_enviadas').notNull().default(0),
    ultimoError: text('ultimo_error'),
    /** La persona aceptó que el contenido del servidor pase por el proveedor del modelo (plan §5.7). */
    consentimiento: boolean('consentimiento').notNull().default(false),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp('actualizado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('mcp_cuentas_persona_id').on(t.tenantId, t.usuarioId, t.id),
    unique('mcp_cuentas_persona_servidor').on(t.tenantId, t.usuarioId, t.servidorId),
    foreignKey({ name: 'mcp_cuentas_servidor_fk', columns: [t.tenantId, t.servidorId], foreignColumns: [mcpServidores.tenantId, mcpServidores.id] }),
    check('mcp_cuenta_estado', sql`${t.estado} IN (${ESTADO_CUENTA})`),
    check('mcp_cuenta_activa', sql`${t.estado} <> 'activa' or (${t.credencialesCifradas} is not null and ${t.claveVersion} is not null and ${t.consentimiento})`),
    check('mcp_cuenta_cifrado', sql`(${t.credencialesCifradas} is null) = (${t.claveVersion} is null)`),
    check('mcp_cuenta_version', sql`${t.versionCredencial} >= 0 and ${t.escriturasEnviadas} >= 0`),
    check('mcp_cuenta_error', sql`${t.ultimoError} is null or ${t.ultimoError} ~ '^[a-z_]{1,60}$'`),
    index('idx_mcp_cuentas_servidor').on(t.tenantId, t.servidorId),
  ],
);

/**
 * Autorizaciones OAuth EN CURSO (de «Conectar» a la vuelta del navegador). El `state` solo se guarda como hash y es de
 * un solo uso: se consume con `update … set usada_en = now() where estado_hash = $1 and usada_en is null and
 * expira_en > now() returning …`. Lo demás (verificador PKCE, metadatos del emisor, registro) va cifrado con
 * `aadDeAutorizacion`. Se purgan las vencidas.
 */
export const mcpAutorizaciones = core.table(
  'mcp_autorizaciones',
  {
    id: uuid('id').primaryKey().default(sql`uuidv7()`),
    tenantId: text('tenant_id').notNull(),
    usuarioId: text('usuario_id').notNull(),
    cuentaId: uuid('cuenta_id').notNull(),
    estadoHash: text('estado_hash').notNull(),
    /** `PendienteDeAutorizacion` cifrado. */
    pendienteCifrado: text('pendiente_cifrado').notNull(),
    claveVersion: smallint('clave_version').notNull(),
    expiraEn: timestamp('expira_en', { withTimezone: true }).notNull(),
    usadaEn: timestamp('usada_en', { withTimezone: true }),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // La llave lleva `usuario_id`: nadie cuelga una autorización de la cuenta de otra persona.
    foreignKey({
      name: 'mcp_autorizaciones_cuenta_fk',
      columns: [t.tenantId, t.usuarioId, t.cuentaId],
      foreignColumns: [mcpCuentas.tenantId, mcpCuentas.usuarioId, mcpCuentas.id],
    }),
    uniqueIndex('uq_mcp_autorizaciones_estado').on(t.tenantId, t.estadoHash),
    check('mcp_autorizacion_estado_hash', sql`${t.estadoHash} ~ '^[0-9a-f]{64}$'`),
    check('mcp_autorizacion_vence', sql`${t.expiraEn} > ${t.creadoEn} and ${t.expiraEn} <= ${t.creadoEn} + interval '15 minutes'`),
    index('idx_mcp_autorizaciones_vencen').on(t.tenantId, t.expiraEn),
  ],
);
