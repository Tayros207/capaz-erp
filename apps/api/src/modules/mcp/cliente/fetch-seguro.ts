import type { FetchLike } from '@modelcontextprotocol/client';
import { pedir, PeticionFallida, type MetodoHttp, type OpcionesDePedir } from '../../../core/conectores/pedir.js';
import { MAX_BYTES_PETICION, MAX_BYTES_RESPUESTA, TIEMPO_POR_LLAMADA_MS } from '../domain/limites.js';
import { unirSenales } from './limite.js';

// El `fetch` que se le da al SDK de MCP (transporte y OAuth): TODA petición pasa por `pedir` (https, IP validada y
// fijada, hosts permitidos, sin redirecciones, topes). El SDK nunca usa el `fetch` global.
//
//  - `transporte`: solo POST a la URL exacta del servidor. GET (canal SSE aparte) y DELETE (cerrar sesión) se
//    contestan aquí mismo con 405, sin red: no se aceptan mensajes que el servidor inicie y no hay sesiones.
//  - `oauth`: GET (descubrimiento) y POST (token, registro) a cualquier destino que `pedir` acepte.

/** La red que vale para un servidor. `senal` corta TODAS sus peticiones (se une a la que traiga cada una). */
export type PoliticaDeRed = Pick<OpcionesDePedir, 'permitirLocales' | 'resolver' | 'hostsPermitidos'> & {
  tiempoMs?: number;
  maxBytesRespuesta?: number;
  senal?: AbortSignal;
};

export type ModoDeFetch = { tipo: 'oauth' } | { tipo: 'transporte'; servidor: URL };

const SIN_CUERPO = new Set([101, 204, 205, 304]);

function cuerpoDeInit(body: RequestInit['body']): string | Uint8Array | undefined {
  if (body === undefined || body === null) return undefined;
  if (typeof body === 'string') return body;
  if (body instanceof URLSearchParams) return body.toString();
  if (body instanceof Uint8Array) return body;
  if (body instanceof ArrayBuffer) return new Uint8Array(body);
  // Streams, FormData o Blob: el SDK no los usa; mejor fallar que mandar algo a medias.
  throw new TypeError('Cuerpo de petición no soportado por el cliente MCP.');
}

function metodoPermitido(metodo: string, modo: ModoDeFetch): metodo is MetodoHttp {
  return modo.tipo === 'transporte' ? metodo === 'POST' : metodo === 'GET' || metodo === 'POST';
}

const mismaDireccion = (a: string, b: URL): boolean => {
  const u = new URL(a);
  u.hash = '';
  const v = new URL(b.href);
  v.hash = '';
  return u.href === v.href;
};

/** Un `fetch` (forma `FetchLike` del SDK) que solo sale por `pedir`. */
export function crearFetchSeguro(red: PoliticaDeRed, modo: ModoDeFetch): FetchLike {
  return async (entrada, init) => {
    const url = String(entrada);
    const metodo = (init?.method ?? 'GET').toUpperCase();
    if (modo.tipo === 'transporte' && (metodo === 'GET' || metodo === 'DELETE')) return new Response(null, { status: 405, statusText: 'Method Not Allowed' });
    if (!metodoPermitido(metodo, modo)) throw new PeticionFallida('destino_no_permitido', 'metodo');
    if (modo.tipo === 'transporte' && !mismaDireccion(url, modo.servidor)) throw new PeticionFallida('destino_no_permitido', 'otra_direccion');
    const cabeceras: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => (cabeceras[k] = v));
    const r = await pedir(
      { url, metodo, cabeceras, cuerpo: cuerpoDeInit(init?.body) },
      {
        permitirLocales: red.permitirLocales,
        resolver: red.resolver,
        hostsPermitidos: red.hostsPermitidos,
        tiempoMs: red.tiempoMs ?? TIEMPO_POR_LLAMADA_MS,
        maxBytesRespuesta: red.maxBytesRespuesta ?? MAX_BYTES_RESPUESTA,
        maxBytesCuerpo: MAX_BYTES_PETICION,
        senal: unirSenales(init?.signal, red.senal),
      },
    );
    if (r.estado < 200 || r.estado > 599) throw new PeticionFallida('respuesta_invalida', 'estado');
    return new Response(SIN_CUERPO.has(r.estado) ? null : new Uint8Array(r.cuerpo), { status: r.estado, headers: r.cabeceras });
  };
}
