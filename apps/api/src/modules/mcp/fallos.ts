import { rechazo } from '@capaz/shared';
import type { ContextoDeHerramienta } from '../../core/herramientas/tipos.js';
import { codigoDeRespuesta, ErrorMcp } from './cliente/errores.js';
import { ServidorInvalido } from './domain/catalogo.js';
import type { Rechazo } from './puerta.js';
import type { ServicioMcp } from './servicio.js';

// De los errores del cliente MCP a un rechazo de herramienta. Solo sale el mensaje fijo (y, en datos mal formados, el
// detalle del validador, que ya viene marcado como externo). NUNCA se registra ni se devuelve `ErrorMcp.cause`: puede
// llevar el cuerpo crudo que mandó el servidor.

const mensajeDe = (e: ErrorMcp): string => (e.codigo === 'argumentos_invalidos' && e.detalle?.startsWith('Los datos') ? e.detalle : e.message);

/** El rechazo que corresponde; lo que no es un error conocido sigue su camino (el ejecutor lo trata como interno). */
export function comoRechazo(error: unknown): Rechazo {
  if (error instanceof ErrorMcp) return rechazo(codigoDeRespuesta(error.codigo), mensajeDe(error)) as Rechazo;
  if (error instanceof ServidorInvalido) return rechazo('solicitud_invalida', error.message) as Rechazo;
  throw error;
}

/** Estos fallos aseguran que el servidor NO llegó a hacer el cambio; con cualquier otro, no se sabe. */
const NO_SE_HIZO = new Set(['argumentos_invalidos', 'cuenta_sin_conectar', 'cuenta_por_reconectar', 'permiso_insuficiente', 'destino_no_permitido']);

export function falloDeEscritura(error: unknown, enviada: boolean): Rechazo {
  if (!enviada || !(error instanceof ErrorMcp) || NO_SE_HIZO.has(error.codigo)) return comoRechazo(error);
  return rechazo(codigoDeRespuesta(error.codigo), `${mensajeDe(error)} No se sabe si el cambio llegó a hacerse: revísalo en el servicio antes de repetirlo.`) as Rechazo;
}

/** Corre `fn` ocupando un lugar de llamada externa; si no queda, no espera. */
export async function conLugar<T>(s: ServicioMcp, ctx: ContextoDeHerramienta, fn: () => Promise<T>): Promise<T | Rechazo> {
  const soltar = s.simultaneas.tomar(ctx.empresaId, ctx.usuarioId);
  if (!soltar) return rechazo('demasiados_intentos', 'Hay otras consultas a servicios externos en curso. Espera a que terminen e inténtalo de nuevo.') as Rechazo;
  try {
    return await fn();
  } finally {
    soltar();
  }
}
