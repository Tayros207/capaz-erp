import { NOTION } from './catalogo-notion.js';

// Catálogo FIJO de servidores MCP revisados (en el código, no en la base) y resolución de un servidor configurado
// por una empresa: uno de catálogo (`catalogo = 'notion'`) o uno a medida que agregó un administrador por URL.
// Nada de este archivo es propio de Notion: Notion es solo la primera entrada de `CATALOGO`.

export type Clasificacion = 'lectura' | 'escritura';
export type PoliticaDeNuevas = 'escritura' | 'apagada';
/** `auto`: prueba `server/discover` (2026-07-28) y cae a `initialize` si el servidor es anterior. */
export type ModoDeVersion = 'auto' | { pin: string };

export type OperacionDeCatalogo = {
  /** La SUGERIDA por revisión. Solo vale como lectura si además `hashEsquema` coincide (o lo revisa un administrador). */
  clasificacion: Clasificacion;
  /** sha256 de la definición revisada con una cuenta real (`hashDeOperacion`); `null` = sin confirmar. */
  hashEsquema: string | null;
  /** Qué hace, con palabras nuestras: es texto revisado, no la descripción del servidor. */
  resumen: string;
};

export type ServidorDeCatalogo = {
  codigo: string;
  nombre: string;
  url: string;
  /** Emisor OAuth esperado (`issuer`): si el servidor anuncia otro, no se conecta. */
  emisor: string;
  /** Hosts exactos a los que se permite hablar (MCP, metadatos OAuth, token, registro). */
  hostsPermitidos: readonly string[];
  version: ModoDeVersion;
  /** Qué hacer con una operación que no está en `operaciones`: nunca es lectura. */
  operacionesNuevas: PoliticaDeNuevas;
  fuente: string;
  revisadoEn: string;
  /** `false`: nombres tomados de la documentación, sin una cuenta autorizada que los confirme. */
  confirmado: boolean;
  operaciones: Readonly<Record<string, OperacionDeCatalogo>>;
};

export const CATALOGO: Readonly<Record<string, ServidorDeCatalogo>> = { [NOTION.codigo]: NOTION };

export const servidorDeCatalogo = (codigo: string): ServidorDeCatalogo | null => (Object.hasOwn(CATALOGO, codigo) ? CATALOGO[codigo]! : null);

/**
 * Hosts que solo puede usar su servidor de catálogo: uno a medida no puede nombrarlos como su emisor OAuth (si no,
 * la persona autorizaría en Notion y el token iría al servidor a medida; auditoría A3).
 */
export const hostsDelCatalogo = (): string[] => [...new Set(Object.values(CATALOGO).flatMap((c) => [...c.hostsPermitidos, new URL(c.emisor).host].map((h) => h.toLowerCase())))];

/** Puertos que puede usar un servidor a medida (los de catálogo, el de su URL). */
export const PUERTOS_A_MEDIDA: readonly number[] = [443, 8443];

export class ServidorInvalido extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'ServidorInvalido';
  }
}

/**
 * Forma de la URL de un servidor a medida (sin red): https, sin usuario ni contraseña, sin consulta (`?`, donde suelen
 * ir secretos) ni fragmento, puerto 443 u 8443, y de largo razonable. Que la dirección resuelta sea pública lo
 * comprueba `pedir` en CADA petición (también las de OAuth).
 */
export function validarUrlDeServidor(texto: string, permitirLocales: boolean): URL {
  if (texto.length > 2_000) throw new ServidorInvalido('La dirección del servidor es demasiado larga.');
  let url: URL;
  try {
    url = new URL(texto.trim());
  } catch {
    throw new ServidorInvalido('La dirección del servidor no es una URL válida.');
  }
  if (url.protocol !== 'https:' && !(permitirLocales && url.protocol === 'http:')) throw new ServidorInvalido('La dirección del servidor debe empezar con https://.');
  if (url.username || url.password) throw new ServidorInvalido('La dirección del servidor no puede llevar usuario ni contraseña.');
  if (url.hash) throw new ServidorInvalido('La dirección del servidor no puede llevar «#».');
  if (url.search || url.href.includes('?')) throw new ServidorInvalido('La dirección del servidor no puede llevar «?»: si necesita una clave, no va en la dirección.');
  if (!permitirLocales && !PUERTOS_A_MEDIDA.includes(Number(url.port || 443))) throw new ServidorInvalido('La dirección del servidor solo puede usar el puerto 443 u 8443.');
  return url;
}

/** Lo que la empresa guardó de un servidor (una fila de `core.mcp_servidores`). */
export type ServidorConfigurado = { catalogo: string | null; url: string | null; operacionesNuevas: PoliticaDeNuevas };

export type ServidorResuelto = {
  url: URL;
  /** `null`: servidor a medida, cualquier host público. */
  hostsPermitidos: readonly string[] | null;
  version: ModoDeVersion;
  operacionesNuevas: PoliticaDeNuevas;
  catalogo: ServidorDeCatalogo | null;
};

/** Lo que se muestra de la dirección de un servidor a quien no lo administra: solo el origen (sin ruta). */
export const direccionParaMostrar = (url: URL, administra: boolean): string => (administra ? url.href : url.origin);

/** La URL y la red que valen para un servidor. Los de catálogo usan SIEMPRE la URL y los hosts del código. */
export function resolverServidor(s: ServidorConfigurado, permitirLocales: boolean): ServidorResuelto {
  if (s.catalogo !== null) {
    const c = servidorDeCatalogo(s.catalogo);
    if (!c) throw new ServidorInvalido('Ese servidor ya no está en el catálogo.');
    // La política más estricta gana: la empresa puede apagar las nuevas aunque el catálogo las permita como escritura.
    const nuevas: PoliticaDeNuevas = s.operacionesNuevas === 'apagada' || c.operacionesNuevas === 'apagada' ? 'apagada' : 'escritura';
    return { url: new URL(c.url), hostsPermitidos: c.hostsPermitidos, version: c.version, operacionesNuevas: nuevas, catalogo: c };
  }
  if (s.url === null) throw new ServidorInvalido('El servidor no tiene dirección.');
  return { url: validarUrlDeServidor(s.url, permitirLocales), hostsPermitidos: null, version: 'auto', operacionesNuevas: s.operacionesNuevas, catalogo: null };
}
