// Topes del módulo MCP (plan §3). Constantes puras: la configuración del despliegue (`MCP_TIEMPO_MS`) las puede
// bajar, nunca subir por encima de estos máximos.

/** Tiempo total de una llamada externa (conectar + operación). */
export const TIEMPO_POR_LLAMADA_MS = 15_000;
/** Tiempo total de una operación OAuth (descubrir y registrarse, canjear el código o refrescar). */
export const TIEMPO_TOTAL_OAUTH_MS = 20_000;
/** Llamadas a servidores MCP por turno del asistente. */
export const MAX_LLAMADAS_POR_TURNO = 6;
/** Respuesta HTTP ya descomprimida (Vercel corta en 4.5 MB). */
export const MAX_BYTES_RESPUESTA = 2_000_000;
/** Cuerpo HTTP enviado. */
export const MAX_BYTES_PETICION = 1_000_000;
/** Argumentos de una operación, serializados. */
export const MAX_BYTES_ARGUMENTOS = 256_000;
/** Operaciones que se aceptan en un `tools/list` (Notion documenta 71). */
export const MAX_OPERACIONES = 300;
/** Páginas de `tools/list`. */
export const MAX_PAGINAS_DE_LISTADO = 10;
/** Esquema de una operación (entrada o salida), serializado. */
export const MAX_BYTES_ESQUEMA = 64_000;
/** Profundidad de un esquema. */
export const MAX_PROFUNDIDAD_ESQUEMA = 32;
/** Texto externo que llega al modelo por llamada. */
export const MAX_TEXTO_AL_MODELO = 20_000;
/** Descripción de una operación que se muestra (a la persona o al modelo). */
export const MAX_TEXTO_DESCRIPCION = 2_000;
/** Vida de una autorización OAuth pendiente (`state` + PKCE). */
export const TIEMPO_DE_AUTORIZACION_MS = 10 * 60_000;
/** Se refresca el acceso cuando le queda menos que esto. */
export const MARGEN_DE_REFRESCO_MS = 2 * 60_000;
