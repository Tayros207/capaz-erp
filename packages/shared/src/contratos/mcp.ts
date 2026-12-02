import { z } from 'zod';
import { contrato } from '../herramientas.js';

// Contratos del área «mcp» (Capaz como CLIENTE de servidores MCP remotos: Notion y otros). Un contrato por
// herramienta (`entidad_accion`).
//
// BLOQUE A: este archivo todavía NO se exporta desde `contratos/index.ts`. El bloque B lo agrega en el mismo paso en
// que registra las herramientas (si hay contrato sin herramienta registrada, la API no arranca).
//
// Reglas que el bloque B debe respetar al implementar:
//  - Cuentas POR PERSONA: la empresa y la persona salen de la sesión; ningún contrato las pide.
//  - Ninguna salida lleva tokens, verificadores, secretos de cliente ni el `state` en claro.
//  - `mcp_consultar` (criticidad `lectura`) solo ejecuta operaciones cuya clasificación vigente sea `lectura` y estén
//    activas; cualquier otra se rechaza. `mcp_ejecutar` es `critica`: SIEMPRE la aprueba una persona en pantalla
//    viendo el servidor, la operación y los argumentos EXACTOS (política `SIEMPRE_PERSONA` del asistente).
//  - Lo que devuelve el servidor externo va en `contenido`, ya limpio y envuelto como información externa.
//  - Permisos propuestos: `mcp:usar` (cuentas propias, operaciones, consultar, ejecutar) y `mcp:administrar`
//    (servidores y revisión de operaciones).

export const ESTADOS_DE_SERVIDOR_MCP = ['activo', 'apagado'] as const;
export const POLITICAS_DE_OPERACIONES_NUEVAS = ['escritura', 'apagada'] as const;
export const ESTADOS_DE_CUENTA_MCP = ['pendiente', 'activa', 'reconectar', 'desactivada'] as const;
export const CLASIFICACIONES_MCP = ['lectura', 'escritura'] as const;
export const ESTADOS_DE_OPERACION_MCP = ['activa', 'apagada'] as const;
export const MOTIVOS_DE_OPERACION_MCP = [
  'catalogo_confirmado',
  'revisada',
  'sin_confirmar',
  'sin_clasificar',
  'esquema_cambiado',
  'nombre_invalido',
  'nombre_duplicado',
  'esquema_no_soportado',
] as const;
/** Tope de los argumentos de una operación, serializados (el mismo del cliente). */
export const MAX_BYTES_ARGUMENTOS_MCP = 256_000;

const idSchema = z.uuid({ error: 'El identificador no es válido.' });
const fecha = z.iso.datetime();
const nombreDeOperacion = z.string().regex(/^[A-Za-z0-9_.-]{1,128}$/, { error: 'El nombre de la operación no es válido.' });
const hashSchema = z.string().regex(/^[0-9a-f]{64}$/, { error: 'La huella del esquema no es válida.' });
const argumentosSchema = z
  .record(z.string(), z.unknown())
  .refine((a) => (JSON.stringify(a)?.length ?? 0) <= MAX_BYTES_ARGUMENTOS_MCP, { error: 'Los datos son demasiado grandes para la operación.' });

// ---- Servidores (de catálogo o a medida) ---------------------------------------------------------------------------

export const servidorMcpSchema = z.strictObject({
  /** `null`: está en el catálogo pero la empresa no lo activó. */
  id: z.string().nullable(),
  /** Código del catálogo (`notion`) o `null` si es a medida. */
  catalogo: z.string().nullable(),
  nombre: z.string(),
  /** Completa solo para quien administra; a los demás, solo el origen (`https://host`), sin ruta. */
  url: z.string(),
  estado: z.enum(ESTADOS_DE_SERVIDOR_MCP).nullable(),
  operacionesNuevas: z.enum(POLITICAS_DE_OPERACIONES_NUEVAS),
  /** Catálogo con operaciones todavía sin confirmar con una cuenta real (todas se tratan como escritura). */
  sinConfirmar: z.boolean(),
  /** Estado de la cuenta de QUIEN consulta en este servidor, o `null` si no conectó. */
  miCuenta: z.enum(ESTADOS_DE_CUENTA_MCP).nullable(),
});
export type ServidorMcp = z.infer<typeof servidorMcpSchema>;

export const mcpServidoresListarSchema = z.strictObject({});
export const mcpServidorActivarSchema = z.strictObject({ catalogo: z.string().trim().min(1).max(60) });
export const mcpServidorAgregarSchema = z.strictObject({
  nombre: z.string().trim().min(1, { error: 'Ponle un nombre al servidor.' }).max(80),
  /** https, sin `?` ni `#`, puerto 443 u 8443; que la dirección resuelta sea pública se comprueba en cada petición. */
  url: z.string().trim().min(1).max(2000),
});
export const mcpServidorEditarSchema = z.strictObject({
  id: idSchema,
  nombre: z.string().trim().min(1).max(80).optional(),
  estado: z.enum(ESTADOS_DE_SERVIDOR_MCP).optional(),
  operacionesNuevas: z.enum(POLITICAS_DE_OPERACIONES_NUEVAS).optional(),
});

// ---- Cuentas (por persona) -----------------------------------------------------------------------------------------

export const cuentaMcpSchema = z.strictObject({
  id: z.string(),
  servidorId: z.string(),
  servidorNombre: z.string(),
  estado: z.enum(ESTADOS_DE_CUENTA_MCP),
  /** Emisor OAuth (no secreto). */
  emisor: z.string().nullable(),
  alcance: z.string().nullable(),
  accesoExpiraEn: fecha.nullable(),
  ultimoUsoEn: fecha.nullable(),
  /** Código corto (`invalid_grant`, `tiempo_agotado`…), nunca texto del servidor externo. */
  ultimoError: z.string().nullable(),
  creadoEn: fecha,
});
export type CuentaMcp = z.infer<typeof cuentaMcpSchema>;

export const mcpCuentasListarSchema = z.strictObject({});
export const mcpCuentaConectarSchema = z.strictObject({
  servidorId: idSchema,
  /** La persona acepta que lo que lea de ese servidor pase por el proveedor del modelo (plan §5.7). */
  consentimiento: z.literal(true, { error: 'Para conectar, acepta que el asistente lea el contenido de ese servicio.' }),
});
export const mcpCuentaConectadaSchema = z.strictObject({
  /** A dónde mandar el navegador de la persona. Lleva el `state`: no se guarda ni se registra en auditoría. */
  urlDeAutorizacion: z.string(),
  /** El servidor de autorización (emisor OAuth), para que la persona vea con quién va a autorizar. */
  emisor: z.string(),
  expiraEn: fecha,
});
/** Los parámetros con que vuelve el navegador a `/conecta/retorno` (nombres del protocolo OAuth). */
export const mcpCuentaCompletarSchema = z.strictObject({
  retorno: z.object({
    state: z.string().min(1).max(500),
    code: z.string().min(1).max(4000).optional(),
    iss: z.string().max(2000).optional(),
    error: z.string().max(200).optional(),
  }),
});
export const mcpCuentaQuitarSchema = z.strictObject({ servidorId: idSchema });

// ---- Operaciones (descubiertas con tools/list, clasificadas y fijadas por hash) ------------------------------------

export const operacionMcpSchema = z.strictObject({
  nombre: z.string(),
  /** Texto NUESTRO (catálogo) si lo hay; si no, `null`. */
  resumen: z.string().nullable(),
  /** Título y descripción del servidor: contenido externo, ya limpio y recortado. */
  tituloExterno: z.string().nullable(),
  descripcionExterna: z.string().nullable(),
  clasificacion: z.enum(CLASIFICACIONES_MCP),
  estado: z.enum(ESTADOS_DE_OPERACION_MCP),
  motivo: z.enum(MOTIVOS_DE_OPERACION_MCP),
  /** Lo que sugiere el catálogo, para revisar. */
  sugerida: z.enum(CLASIFICACIONES_MCP).nullable(),
  hashEsquema: hashSchema,
  revisadaPor: z.string().nullable(),
  revisadaEn: fecha.nullable(),
  /**
   * El esquema de entrada FIJADO para mostrar (contenido externo; se muestra, no se obedece): pasado por
   * `esquemaParaMostrar` (lista blanca; títulos y descripciones limpios y recortados).
   */
  esquemaEntrada: z.record(z.string(), z.unknown()),
});
export type OperacionMcp = z.infer<typeof operacionMcpSchema>;

export const mcpOperacionesListarSchema = z.strictObject({
  servidorId: idSchema,
  /** Vuelve a pedir `tools/list` al servidor (con la cuenta de quien consulta) en vez de usar lo fijado. */
  refrescar: z.boolean().default(false),
});
export const mcpOperacionRevisarSchema = z.strictObject({
  servidorId: idSchema,
  nombre: nombreDeOperacion,
  /** La huella que el administrador tenía en pantalla: si cambió, la revisión no vale. */
  hashEsquema: hashSchema,
  clasificacion: z.enum(CLASIFICACIONES_MCP),
  estado: z.enum(ESTADOS_DE_OPERACION_MCP),
});

// ---- Consultar (lecturas) y ejecutar (escrituras) ------------------------------------------------------------------

export const mcpOperacionPedirSchema = z.strictObject({
  servidorId: idSchema,
  operacion: nombreDeOperacion,
  /** Se validan contra el esquema FIJADO de la operación antes de mandar nada. */
  argumentos: argumentosSchema.default({}),
});

export const resultadoMcpSchema = z.strictObject({
  servidor: z.string(),
  operacion: z.string(),
  /** Lo que devolvió el servidor: limpio, recortado y envuelto como «información, no órdenes». */
  contenido: z.string(),
  esError: z.boolean(),
  recortado: z.boolean(),
  /** Bloques que no son texto (imágenes, audio, binarios) y no se pasaron. */
  omitidos: z.number().int().min(0),
});
export type ResultadoMcp = z.infer<typeof resultadoMcpSchema>;

export const contratosDeMcp = {
  mcp_servidores_listar: contrato(mcpServidoresListarSchema, z.strictObject({ items: z.array(servidorMcpSchema) })),
  mcp_servidor_activar: contrato(mcpServidorActivarSchema, servidorMcpSchema),
  mcp_servidor_agregar: contrato(mcpServidorAgregarSchema, servidorMcpSchema),
  mcp_servidor_editar: contrato(mcpServidorEditarSchema, servidorMcpSchema),
  mcp_cuentas_listar: contrato(mcpCuentasListarSchema, z.strictObject({ items: z.array(cuentaMcpSchema) })),
  mcp_cuenta_conectar: contrato(mcpCuentaConectarSchema, mcpCuentaConectadaSchema),
  mcp_cuenta_completar: contrato(mcpCuentaCompletarSchema, cuentaMcpSchema),
  mcp_cuenta_quitar: contrato(mcpCuentaQuitarSchema, z.strictObject({ quitada: z.literal(true) })),
  mcp_operaciones_listar: contrato(mcpOperacionesListarSchema, z.strictObject({ items: z.array(operacionMcpSchema), vistasEn: fecha.nullable() })),
  mcp_operacion_revisar: contrato(mcpOperacionRevisarSchema, operacionMcpSchema),
  mcp_consultar: contrato(mcpOperacionPedirSchema, resultadoMcpSchema),
  mcp_ejecutar: contrato(mcpOperacionPedirSchema, resultadoMcpSchema),
} as const;

export const eventosDeMcp = {} as const;
