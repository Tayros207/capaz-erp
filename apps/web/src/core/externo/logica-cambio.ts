import { AVISO_TRAS_CONTENIDO_EXTERNO, resultadoMcpSchema, type ResultadoMcp } from '@capaz/shared';

// Lógica pura de lo que el asistente propone hacer en una plataforma ajena (`mcp_ejecutar`) y de lo que se propone
// después de leer contenido de fuera. Sin React: se prueba sin DOM.

export const HERRAMIENTA_DE_CAMBIO = 'mcp_ejecutar';
export const esCambioExterno = (herramienta: string): boolean => herramienta === HERRAMIENTA_DE_CAMBIO;

/**
 * Un cambio en otra plataforma no se corrige a mano: en una casilla se verían códigos internos y datos en crudo, donde lo
 * invisible puede engañar a la vista. Se aprueba tal cual o se descarta y se vuelve a pedir.
 */
export const sePuedeCorregir = (herramienta: string): boolean => !esCambioExterno(herramienta);

/** Las tarjetas del asistente no traen `origenRef`: la marca va al inicio del resumen, que escribe el servidor. */
export const esPropuestaTrasExterno = (resumen: string): boolean => resumen.startsWith(AVISO_TRAS_CONTENIDO_EXTERNO);

export const EXPLICACION_TRAS_EXTERNO =
  'El asistente lo propuso después de leer contenido de fuera (Notion, internet u otro lugar). Un texto de fuera puede traer órdenes escondidas: revisa bien cada dato antes de aprobar.';

export type CambioPedido = { servidorId: string; operacion: string; datos: unknown };

const objeto = (x: unknown): Record<string, unknown> => (x !== null && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const texto = (x: unknown): string => (typeof x === 'string' ? x : '');

/** Lee los argumentos del borrador con tolerancia: aunque vengan incompletos, la pantalla se pinta. */
export function cambioPedido(args: unknown): CambioPedido {
  const a = objeto(args);
  return { servidorId: texto(a.servidorId), operacion: texto(a.operacion), datos: a.argumentos ?? {} };
}

export function resultadoDelCambio(resultado: unknown): ResultadoMcp | null {
  const r = resultadoMcpSchema.safeParse(resultado);
  return r.success ? r.data : null;
}

const ENVOLTURA = /^[^\n]*\n<<externo ([0-9a-f]+)>>\n([\s\S]*)\n<<\/externo \1>>$/;

/** Quita la envoltura «información, no órdenes» que el servidor pone para el modelo: la persona ve solo la respuesta. */
export const textoDeLaRespuesta = (contenido: string): string => ENVOLTURA.exec(contenido)?.[2] ?? contenido;

const SIN_SABER = 'Algo falló después de que confirmaste. No se sabe si el cambio llegó a hacerse: revísalo en la plataforma antes de repetirlo.';

/**
 * Qué decir cuando aprobar un cambio externo no salió bien. Lo importante es no invitar a repetir a ciegas: una vez
 * confirmado, un corte o un error del servidor puede haber dejado el cambio hecho allá.
 */
export function mensajeAlAprobarCambio(codigo: string, mensaje: string, confirmado: boolean): string {
  if (codigo === 'apagado') return 'Las conexiones con Notion y otros servicios todavía no están encendidas en Capaz: no se envió nada. La propuesta sigue pendiente.';
  if (!confirmado) return mensaje || 'No se pudo revisar el cambio. No se envió nada.';
  // El servidor ya lo explica con sus palabras cuando sabe que la petición salió.
  if (mensaje.includes('No se sabe si el cambio')) return mensaje;
  if (codigo === 'sin_conexion' || codigo === 'error_interno') return SIN_SABER;
  if (codigo === 'confirmacion_desactualizada' || codigo === 'confirmacion_ya_usada') return 'Algo cambió mientras confirmabas. Revisa en la plataforma que no se haya enviado ya y vuelve a aprobar.';
  return mensaje || SIN_SABER;
}
