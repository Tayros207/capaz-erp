import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import type { Readable } from 'node:stream';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';
import { DestinoNoPermitido, direccionPublica, resolverReal, validarUrl, type DestinoValido, type Resolver } from './destinos.js';

// Petición saliente segura que DEVUELVE la respuesta (a diferencia de `enviar.ts`, que la descarta). La usan los
// clientes que hablan con servicios externos (MCP, OAuth). Reglas, todas obligatorias:
//  - solo https (http solo con `permitirLocales`, que es de pruebas), sin usuario ni contraseña en la URL;
//  - el nombre se resuelve UNA vez, toda dirección resuelta debe ser pública, y la conexión va a esa dirección fijada
//    (sin segundo DNS: evita el cambio de DNS entre la validación y el envío);
//  - lista opcional de hosts permitidos (`host` exacto, con puerto si no es el de siempre), mirada ANTES del DNS;
//  - más estricto que los webhooks (`destinos.ts`): en IPv6 solo unicast global (2000::/3) sin rangos especiales, y
//    fuera algunas IPv4 de infraestructura y de nube; sin lista de hosts, solo los puertos 443 y 8443;
//  - nunca sigue redirecciones: un 3xx es un error;
//  - topes de bytes (cuerpo enviado, respuesta ya descomprimida) y un tiempo TOTAL que incluye el DNS.
// Los errores llevan un código fijo y un mensaje en español: nunca la URL ni el contenido.

export const MAX_BYTES_DE_CUERPO = 1_000_000;

export const CODIGOS_DE_FALLO = [
  'destino_no_permitido',
  'host_no_permitido',
  'redireccion_no_permitida',
  'tiempo_agotado',
  'respuesta_muy_grande',
  'cuerpo_muy_grande',
  'codificacion_no_soportada',
  'respuesta_invalida',
  'error_de_red',
  'cancelada',
] as const;
export type CodigoDeFallo = (typeof CODIGOS_DE_FALLO)[number];

const MENSAJES: Record<CodigoDeFallo, string> = {
  destino_no_permitido: 'La dirección del servicio externo no está permitida.',
  host_no_permitido: 'El servicio externo no está en la lista de servidores permitidos.',
  redireccion_no_permitida: 'El servicio externo respondió con una redirección; no se sigue.',
  tiempo_agotado: 'El servicio externo tardó demasiado en responder.',
  respuesta_muy_grande: 'La respuesta del servicio externo supera el tamaño permitido.',
  cuerpo_muy_grande: 'Lo que se iba a enviar supera el tamaño permitido.',
  codificacion_no_soportada: 'El servicio externo respondió con una compresión no soportada.',
  respuesta_invalida: 'La respuesta del servicio externo llegó dañada.',
  error_de_red: 'No se pudo conectar con el servicio externo.',
  cancelada: 'La petición al servicio externo se canceló.',
};

export class PeticionFallida extends Error {
  constructor(
    readonly codigo: CodigoDeFallo,
    /** Detalle seguro (sin URL) para registros; nunca se muestra a terceros. */
    readonly detalle?: string,
  ) {
    super(MENSAJES[codigo]);
    this.name = 'PeticionFallida';
  }
}

export type MetodoHttp = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type PeticionSegura = {
  url: string;
  metodo: MetodoHttp;
  cabeceras?: Readonly<Record<string, string>>;
  cuerpo?: string | Uint8Array;
};

export type OpcionesDePedir = {
  /** Solo pruebas: acepta http y direcciones privadas o locales. */
  permitirLocales: boolean;
  resolver?: Resolver;
  /** `host` exactos (`mcp.ejemplo.com`, `mcp.ejemplo.com:8443`). `null` o ausente: cualquier host público. */
  hostsPermitidos?: readonly string[] | null;
  /** Tope total: DNS, conexión, cabeceras y cuerpo. */
  tiempoMs: number;
  /** Tope de la respuesta ya descomprimida. */
  maxBytesRespuesta: number;
  maxBytesCuerpo?: number;
  senal?: AbortSignal;
};

export type RespuestaSegura = {
  estado: number;
  /** Nombres en minúsculas. Sin `set-cookie`; sin `content-encoding` ni `content-length` (el cuerpo ya viene descomprimido). */
  cabeceras: Record<string, string>;
  cuerpo: Buffer;
};

/** Cabeceras que pone esta función (o que no se dejan pasar). */
const CABECERAS_RESERVADAS = new Set(['host', 'connection', 'keep-alive', 'content-length', 'transfer-encoding', 'te', 'trailer', 'upgrade', 'expect', 'proxy-authorization', 'proxy-connection', 'accept-encoding']);

/** Puertos permitidos cuando no hay lista de hosts (servidores a medida). */
export const PUERTOS_SIN_LISTA: readonly number[] = [443, 8443];

const UNICAST_GLOBAL = new BlockList();
UNICAST_GLOBAL.addSubnet('2000::', 3, 'ipv6');
const ESPECIALES = new BlockList();
for (const [red, prefijo, tipo] of [
  ['2001::', 23, 'ipv6'], // asignaciones del IETF: Teredo, ORCHID, pruebas…
  ['2001:db8::', 32, 'ipv6'], // documentación
  ['2002::', 16, 'ipv6'], // 6to4 (lleva una IPv4 adentro)
  ['3fff::', 20, 'ipv6'], // documentación (RFC 9637)
  ['192.31.196.0', 24, 'ipv4'], // AS112
  ['192.52.193.0', 24, 'ipv4'], // AMT
  ['192.175.48.0', 24, 'ipv4'], // AS112, delegación directa
  ['168.63.129.16', 32, 'ipv4'], // servicio interno de Azure
] as const) {
  ESPECIALES.addSubnet(red, prefijo, tipo);
}

/** Dirección a la que `pedir` puede conectarse: la regla pública de `destinos.ts` y, además, la lista de arriba. */
export function direccionPermitida(ip: string): boolean {
  const familia = isIP(ip);
  if (familia === 0 || !direccionPublica(ip)) return false;
  if (familia === 4) return !ESPECIALES.check(ip, 'ipv4');
  return UNICAST_GLOBAL.check(ip, 'ipv6') && !ESPECIALES.check(ip, 'ipv6');
}

type ReglasDeDestino = Pick<OpcionesDePedir, 'permitirLocales' | 'resolver' | 'hostsPermitidos'>;

/** Valida la URL, la lista de hosts y el puerto SIN red; después resuelve y valida TODAS las direcciones. No envía nada. */
export async function validarDestinoDePeticion(texto: string, o: ReglasDeDestino): Promise<DestinoValido> {
  let url: URL;
  try {
    url = validarUrl(texto, o.permitirLocales);
  } catch (error) {
    throw new PeticionFallida('destino_no_permitido', error instanceof DestinoNoPermitido ? error.message : undefined);
  }
  if (o.hostsPermitidos && !o.hostsPermitidos.some((h) => h.toLowerCase() === url.host.toLowerCase())) throw new PeticionFallida('host_no_permitido');
  if (!o.permitirLocales && !o.hostsPermitidos && !PUERTOS_SIN_LISTA.includes(Number(url.port || 443))) throw new PeticionFallida('destino_no_permitido', 'puerto');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const direcciones = isIP(host) ? [host] : await (o.resolver ?? resolverReal)(host).catch(() => [] as string[]);
  if (direcciones.length === 0) throw new PeticionFallida('destino_no_permitido', 'sin_resolver');
  if (!o.permitirLocales && !direcciones.every(direccionPermitida)) throw new PeticionFallida('destino_no_permitido', 'direccion_no_publica');
  const direccion = direcciones[0]!;
  return { url, direccion, familia: isIP(direccion) === 6 ? 6 : 4 };
}

/** Envía la petición y devuelve la respuesta completa (ya descomprimida), o lanza `PeticionFallida`. */
export async function pedir(p: PeticionSegura, o: OpcionesDePedir): Promise<RespuestaSegura> {
  const cuerpo = p.cuerpo === undefined ? undefined : typeof p.cuerpo === 'string' ? Buffer.from(p.cuerpo, 'utf8') : Buffer.from(p.cuerpo.buffer, p.cuerpo.byteOffset, p.cuerpo.byteLength);
  if (cuerpo && cuerpo.length > (o.maxBytesCuerpo ?? MAX_BYTES_DE_CUERPO)) throw new PeticionFallida('cuerpo_muy_grande');
  return conLimite(o, async (senal) => {
    const destino = await validarDestinoDePeticion(p.url, o);
    if (senal.aborted) throw senal.reason as PeticionFallida;
    return enviar(destino, p.metodo, cabecerasDeSalida(p.cabeceras, cuerpo), cuerpo, o.maxBytesRespuesta, senal);
  });
}

function cabecerasDeSalida(propias: Readonly<Record<string, string>> | undefined, cuerpo: Buffer | undefined): Record<string, string> {
  const salida: Record<string, string> = {};
  for (const [k, v] of Object.entries(propias ?? {})) if (!CABECERAS_RESERVADAS.has(k.toLowerCase())) salida[k.toLowerCase()] = v;
  salida['accept-encoding'] = 'identity';
  salida['user-agent'] ??= 'Capaz-ERP/1';
  if (cuerpo) salida['content-length'] = String(cuerpo.length);
  return salida;
}

/**
 * Corre `fn` con un tiempo total y la señal externa. Al vencer, aborta con `tiempo_agotado`; si la señal externa se
 * cancela, con `cancelada`. La promesa se rechaza en ese mismo momento aunque `fn` siga esperando (p. ej. un DNS colgado).
 */
async function conLimite<T>(o: Pick<OpcionesDePedir, 'tiempoMs' | 'senal'>, fn: (senal: AbortSignal) => Promise<T>): Promise<T> {
  if (o.senal?.aborted) throw new PeticionFallida('cancelada');
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(new PeticionFallida('tiempo_agotado')), o.tiempoMs);
  const alCancelar = () => control.abort(new PeticionFallida('cancelada'));
  o.senal?.addEventListener('abort', alCancelar, { once: true });
  const abortada = new Promise<never>((_, rechazar) => control.signal.addEventListener('abort', () => rechazar(control.signal.reason as Error), { once: true }));
  try {
    return await Promise.race([fn(control.signal), abortada]);
  } finally {
    clearTimeout(reloj);
    o.senal?.removeEventListener('abort', alCancelar);
  }
}

/** Opciones de Node para conectar a la dirección validada, con SNI y certificado verificados contra el NOMBRE. */
export function opcionesDeNode(d: DestinoValido, metodo: MetodoHttp, cabeceras: Record<string, string>): https.RequestOptions {
  const host = d.url.hostname.replace(/^\[|\]$/g, '');
  return {
    method: metodo,
    hostname: host,
    port: d.url.port || (d.url.protocol === 'https:' ? 443 : 80),
    path: `${d.url.pathname}${d.url.search}`,
    // SNI y la verificación del certificado van contra el NOMBRE; la conexión, contra la dirección validada.
    ...(isIP(host) ? {} : { servername: host }),
    // Node 24 llama con `{ all: true }` y espera una lista; con `all` falso espera (dirección, familia).
    lookup: ((_h: string, op: { all?: boolean } | undefined, cb: (...a: unknown[]) => void) =>
      op?.all ? cb(null, [{ address: d.direccion, family: d.familia }]) : cb(null, d.direccion, d.familia)) as unknown as https.RequestOptions['lookup'],
    headers: cabeceras,
    agent: false,
  };
}

function enviar(d: DestinoValido, metodo: MetodoHttp, cabeceras: Record<string, string>, cuerpo: Buffer | undefined, maxBytes: number, senal: AbortSignal): Promise<RespuestaSegura> {
  const cliente = d.url.protocol === 'https:' ? https : http;
  return new Promise((resolver, rechazar) => {
    let terminado = false;
    const fin = (error: PeticionFallida | null, r?: RespuestaSegura) => {
      if (terminado) return;
      terminado = true;
      if (error) {
        req.destroy();
        rechazar(error);
      } else resolver(r!);
    };
    const req = cliente.request(opcionesDeNode(d, metodo, cabeceras), (res) => {
      const estado = res.statusCode ?? 0;
      if (estado >= 300 && estado < 400) {
        res.resume();
        fin(new PeticionFallida('redireccion_no_permitida'));
        return;
      }
      leerCuerpo(res, maxBytes).then(
        (datos) => fin(null, { estado, cabeceras: cabecerasDeEntrada(res.headers), cuerpo: datos }),
        (error: unknown) => fin(error instanceof PeticionFallida ? error : new PeticionFallida('error_de_red')),
      );
    });
    senal.addEventListener('abort', () => fin(senal.reason as PeticionFallida), { once: true });
    req.on('error', () => fin(new PeticionFallida('error_de_red')));
    req.end(cuerpo);
  });
}

function cabecerasDeEntrada(h: http.IncomingHttpHeaders): Record<string, string> {
  const salida: Record<string, string> = {};
  for (const [k, v] of Object.entries(h)) {
    if (v === undefined || k === 'set-cookie' || k === 'content-encoding' || k === 'content-length' || k === 'transfer-encoding') continue;
    salida[k] = Array.isArray(v) ? v.join(', ') : v;
  }
  return salida;
}

function decodificar(res: http.IncomingMessage): Readable {
  const codificacion = String(res.headers['content-encoding'] ?? 'identity').trim().toLowerCase();
  if (codificacion === 'identity' || codificacion === '') return res;
  const zlib = codificacion === 'gzip' || codificacion === 'x-gzip' ? createGunzip() : codificacion === 'deflate' ? createInflate() : codificacion === 'br' ? createBrotliDecompress() : null;
  if (!zlib) throw new PeticionFallida('codificacion_no_soportada');
  res.on('error', (e) => zlib.destroy(e));
  return res.pipe(zlib);
}

/** Junta el cuerpo con tope de bytes (contados DESPUÉS de descomprimir: una bomba de compresión corta igual). */
function leerCuerpo(res: http.IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolver, rechazar) => {
    let fuente: Readable;
    try {
      fuente = decodificar(res);
    } catch (error) {
      res.destroy();
      rechazar(error);
      return;
    }
    const partes: Buffer[] = [];
    let total = 0;
    fuente.on('data', (c: Buffer) => {
      total += c.length;
      if (total > maxBytes) {
        fuente.destroy();
        res.destroy();
        rechazar(new PeticionFallida('respuesta_muy_grande'));
        return;
      }
      partes.push(c);
    });
    fuente.on('end', () => (res.complete ? resolver(Buffer.concat(partes)) : rechazar(new PeticionFallida('error_de_red'))));
    fuente.on('error', () => rechazar(new PeticionFallida(fuente === res ? 'error_de_red' : 'respuesta_invalida')));
  });
}
