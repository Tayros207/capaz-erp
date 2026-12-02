import { randomUUID } from 'node:crypto';
import { pinoHttp } from 'pino-http';
import type { Logger } from 'pino';
import { contextoActual } from '../http/contexto.js';

/** En los enlaces públicos la llave va en la ruta: quien lea los registros no debe poder abrirlos. */
export const rutaSinSecretos = (url: string): string => url.split('?')[0]!.replace(/(\/v1\/(?:c|p)\/)[^/]+/i, '$1***');

/**
 * Un registro por petición con `requestId`, empresa, usuario, ruta, estado y duración.
 * Va DESPUÉS del middleware de contexto. Los campos de empresa y usuario los llena el guardia de
 * identidad; se leen al terminar la petición, por eso salen completos.
 */
export function crearRegistroHttp(logger: Logger) {
  return pinoHttp({
    logger,
    genReqId: () => contextoActual()?.requestId ?? randomUUID(),
    customProps: () => {
      const c = contextoActual();
      return { requestId: c?.requestId, empresaId: c?.empresaId, usuarioId: c?.usuarioId };
    },
    customLogLevel: (_req, res, error) => (error || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
    // Solo lo mínimo: método y ruta SIN la query ni la llave de un enlace público. Nada de cabeceras ni cuerpos.
    serializers: {
      req: (req: { id: unknown; method: string; url: string }) => ({
        id: req.id,
        method: req.method,
        url: rutaSinSecretos(req.url),
      }),
      res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
    },
  });
}
