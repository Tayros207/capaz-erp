import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { MARGEN_DE_REFRESCO_MS } from './limites.js';

// Reglas OAuth del cliente MCP (especificación de autorización de MCP 2026-07-28, RFC 9728, 8414, 8707, 9207,
// 7636), puras: sin red ni base. La red la pone `cliente/oauth.ts`.

export type MotivoOAuth =
  | 'sin_s256'
  | 'sin_code'
  | 'endpoint_inseguro'
  | 'host_no_permitido'
  | 'recurso_no_coincide'
  | 'sin_registro_de_cliente'
  | 'retorno_invalido'
  | 'emisor_inesperado'
  | 'emisor_reservado'
  | 'dato_muy_largo';

const MENSAJES: Record<MotivoOAuth, string> = {
  sin_s256: 'El servidor de autorización no ofrece PKCE con S256: no se conecta.',
  sin_code: 'El servidor de autorización no ofrece el flujo con código.',
  endpoint_inseguro: 'El servidor de autorización publica direcciones que no son https.',
  host_no_permitido: 'El servidor de autorización usa un servidor fuera de los permitidos.',
  recurso_no_coincide: 'El servidor declara un recurso que no corresponde a su dirección.',
  sin_registro_de_cliente: 'El servidor de autorización no permite registrar a Capaz como cliente.',
  retorno_invalido: 'La dirección de retorno no es válida.',
  emisor_inesperado: 'El servidor anuncia un servidor de autorización distinto del que le corresponde: no se conecta.',
  emisor_reservado: 'Un servidor agregado a mano no puede usar el servidor de autorización de un servicio del catálogo.',
  dato_muy_largo: 'El servidor de autorización mandó un dato demasiado largo.',
};

/** Largo máximo de una dirección o un identificador que manda el servidor de autorización. */
export const MAX_LARGO_DE_DATO = 2_000;
/** Largo máximo de un token de acceso o de refresco. */
export const MAX_LARGO_DE_TOKEN = 8_192;
/** Los métodos de autenticación ante el token que Capaz sabe usar. */
export const METODOS_DE_TOKEN: readonly string[] = ['none', 'client_secret_basic', 'client_secret_post'];

/** Alcance (`scope`) de RFC 6749 §3.3: fichas de caracteres visibles sin `"` ni `\`, separadas por UN espacio. */
const ALCANCE = /^[!#-[\]-~]+(?: [!#-[\]-~]+)*$/;
export const alcanceValido = (texto: string): boolean => texto.length > 0 && texto.length <= 1_000 && ALCANCE.test(texto);

/** Token de acceso o de refresco: caracteres visibles, sin espacios, con tope. */
export const tokenValido = (texto: string): boolean => texto.length > 0 && texto.length <= MAX_LARGO_DE_TOKEN && /^[!-~]+$/.test(texto);

/** Identificador o secreto de cliente (RFC 6749: caracteres visibles y espacio), con tope. */
export const identificadorValido = (texto: string): boolean => texto.length > 0 && texto.length <= MAX_LARGO_DE_DATO && /^[ -~]+$/.test(texto);

export class OAuthNoValido extends Error {
  constructor(readonly motivo: MotivoOAuth) {
    super(MENSAJES[motivo]);
    this.name = 'OAuthNoValido';
  }
}

// ---- state de un solo uso -------------------------------------------------------------------------------------

/** 256 bits al azar. En la base solo se guarda su hash. */
export const nuevoEstado = (): string => randomBytes(32).toString('base64url');
export const hashDeEstado = (estado: string): string => createHash('sha256').update(estado, 'utf8').digest('hex');

/** Compara el `state` que volvió con el hash guardado, en tiempo constante. */
export function estadoCoincide(estado: string | null | undefined, hash: string): boolean {
  if (!estado || !/^[0-9a-f]{64}$/.test(hash)) return false;
  return timingSafeEqual(Buffer.from(hashDeEstado(estado), 'hex'), Buffer.from(hash, 'hex'));
}

// ---- metadatos del servidor de autorización ---------------------------------------------------------------------

/** Lo que se guarda del emisor al empezar (y se reusa al refrescar: no se vuelve a descubrir). */
export type MetadatosDelEmisor = {
  emisor: string;
  autorizacion: string;
  token: string;
  registro: string | null;
  issSoportado: boolean;
  cimdSoportado: boolean;
  metodosDeToken: string[];
};

/** La forma de los metadatos RFC 8414 que importa aquí (compatible con `AuthorizationServerMetadata` del SDK). */
export type MetadatosCrudos = {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  registration_endpoint?: string;
  response_types_supported: string[];
  code_challenge_methods_supported?: string[];
  authorization_response_iss_parameter_supported?: boolean;
  client_id_metadata_document_supported?: boolean;
  token_endpoint_auth_methods_supported?: string[];
};

type Red = { permitirLocales: boolean; hostsPermitidos: readonly string[] | null };

function direccionSegura(texto: string, red: Red, conHost: boolean): string {
  if (texto.length > MAX_LARGO_DE_DATO) throw new OAuthNoValido('dato_muy_largo');
  let url: URL;
  try {
    url = new URL(texto);
  } catch {
    throw new OAuthNoValido('endpoint_inseguro');
  }
  if ((url.protocol !== 'https:' && !(red.permitirLocales && url.protocol === 'http:')) || url.username || url.password) throw new OAuthNoValido('endpoint_inseguro');
  if (conHost && red.hostsPermitidos && !red.hostsPermitidos.some((h) => h.toLowerCase() === url.host.toLowerCase())) throw new OAuthNoValido('host_no_permitido');
  return texto;
}

/**
 * Valida los metadatos del emisor. PKCE S256 debe estar ANUNCIADO (la especificación de MCP pide no seguir si falta).
 * Token y registro los pide Capaz: deben estar en los hosts permitidos. La de autorización solo la abre el navegador
 * de la persona: basta con que sea https.
 */
export function validarMetadatosDelEmisor(m: MetadatosCrudos, red: Red): MetadatosDelEmisor {
  if (!m.code_challenge_methods_supported?.includes('S256')) throw new OAuthNoValido('sin_s256');
  if (!m.response_types_supported.includes('code')) throw new OAuthNoValido('sin_code');
  direccionSegura(m.issuer, red, false);
  return {
    emisor: m.issuer,
    autorizacion: direccionSegura(m.authorization_endpoint, red, false),
    token: direccionSegura(m.token_endpoint, red, true),
    registro: m.registration_endpoint ? direccionSegura(m.registration_endpoint, red, true) : null,
    issSoportado: m.authorization_response_iss_parameter_supported === true,
    cimdSoportado: m.client_id_metadata_document_supported === true,
    metodosDeToken: (m.token_endpoint_auth_methods_supported ?? []).filter((x) => METODOS_DE_TOKEN.includes(x)),
  };
}

/**
 * Quién puede ser el emisor (auditoría A3). Uno de catálogo: exactamente el suyo. Uno a medida: ninguno cuyo emisor
 * o direcciones estén en los hosts de un servicio del catálogo (si no, podría quedarse con el token de Notion).
 */
export function verificarEmisor(m: MetadatosDelEmisor, o: { emisorEsperado: string | null; deCatalogo: boolean; hostsReservados: readonly string[] }): void {
  if (o.emisorEsperado !== null && m.emisor !== o.emisorEsperado) throw new OAuthNoValido('emisor_inesperado');
  if (o.deCatalogo) return;
  const reservados = new Set(o.hostsReservados.map((h) => h.toLowerCase()));
  for (const d of [m.emisor, m.autorizacion, m.token, m.registro]) if (d !== null && reservados.has(new URL(d).host.toLowerCase())) throw new OAuthNoValido('emisor_reservado');
}

/** Los metadatos guardados, en la forma que esperan las funciones del SDK. */
export const metadatosParaElSdk = (m: MetadatosDelEmisor) => ({
  issuer: m.emisor,
  authorization_endpoint: m.autorizacion,
  token_endpoint: m.token,
  ...(m.registro && { registration_endpoint: m.registro }),
  response_types_supported: ['code'],
  code_challenge_methods_supported: ['S256'],
  authorization_response_iss_parameter_supported: m.issSoportado,
  client_id_metadata_document_supported: m.cimdSoportado,
  token_endpoint_auth_methods_supported: m.metodosDeToken,
});

// ---- recurso (RFC 8707) -----------------------------------------------------------------------------------------

/** URL canónica del servidor como recurso: sin fragmento. */
export const recursoCanonico = (servidor: URL): string => {
  const u = new URL(servidor.href);
  u.hash = '';
  return u.href;
};

/**
 * El indicador de recurso que se manda al autorizar y al pedir tokens. Si el servidor publica uno (RFC 9728), debe
 * ser el mismo origen y una ruta que contenga a la del servidor; se manda tal cual. Si no, la URL del servidor.
 */
export function recursoPara(servidor: URL, declarado: string | undefined): string {
  if (declarado === undefined) return recursoCanonico(servidor);
  let configurado: URL;
  try {
    configurado = new URL(declarado);
  } catch {
    throw new OAuthNoValido('recurso_no_coincide');
  }
  const conBarra = (p: string) => (p.endsWith('/') ? p : `${p}/`);
  if (configurado.origin !== servidor.origin || !conBarra(servidor.pathname).startsWith(conBarra(configurado.pathname))) throw new OAuthNoValido('recurso_no_coincide');
  return declarado;
}

// ---- registro del cliente ---------------------------------------------------------------------------------------

export type ModoDeRegistro = 'cimd' | 'dinamico';

/** Primero Client ID Metadata Document (si el emisor lo anuncia y Capaz publica su documento); si no, registro dinámico. */
export function elegirRegistro(m: MetadatosDelEmisor, urlDeMetadatos: string | null): ModoDeRegistro {
  if (m.cimdSoportado && urlDeMetadatos) return 'cimd';
  if (m.registro) return 'dinamico';
  throw new OAuthNoValido('sin_registro_de_cliente');
}

/**
 * Metadatos de Capaz como cliente OAuth público (PKCE, sin secreto). Es el cuerpo del registro dinámico y, con
 * `client_id` igual a su propia URL, el documento que se publica para CIMD.
 */
export function documentoDeCliente(o: { nombre: string; redirectUri: string; clientId?: string; sitio?: string }): Record<string, unknown> {
  return {
    ...(o.clientId && { client_id: o.clientId }),
    client_name: o.nombre,
    redirect_uris: [o.redirectUri],
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    application_type: 'web',
    ...(o.sitio && { client_uri: o.sitio }),
  };
}

/** La dirección a la que vuelve el navegador: https, sin usuario ni fragmento (http solo en pruebas). */
export function validarUrlDeRetorno(texto: string, permitirLocales: boolean): URL {
  let url: URL;
  try {
    url = new URL(texto);
  } catch {
    throw new OAuthNoValido('retorno_invalido');
  }
  if ((url.protocol !== 'https:' && !(permitirLocales && url.protocol === 'http:')) || url.username || url.password || url.hash) throw new OAuthNoValido('retorno_invalido');
  return url;
}

// ---- tokens ------------------------------------------------------------------------------------------------------

/** Hay que refrescar si el acceso vence en menos que el margen. Sin vencimiento conocido, solo ante un 401. */
export const debeRefrescar = (expiraEn: number | null, ahora: number, margen = MARGEN_DE_REFRESCO_MS): boolean => expiraEn !== null && expiraEn - ahora <= margen;

/** Vencimiento absoluto desde `expires_in` (segundos). Un valor absurdo se ignora: se refrescará ante el primer 401. */
export function vencimiento(expiresIn: number | undefined, ahora: number): number | null {
  if (expiresIn === undefined || !Number.isFinite(expiresIn) || expiresIn <= 0 || expiresIn > 366 * 24 * 3600) return null;
  return ahora + Math.floor(expiresIn * 1000);
}

// ---- contexto del cifrado (AAD): un secreto copiado a otra fila, persona o empresa no se descifra ------------------

export const aadDeCuenta = (empresaId: string, usuarioId: string, cuentaId: string) => `mcp-cuenta:${empresaId}:${usuarioId}:${cuentaId}`;
export const aadDeAutorizacion = (empresaId: string, usuarioId: string, autorizacionId: string) => `mcp-autorizacion:${empresaId}:${usuarioId}:${autorizacionId}`;
export const aadDeRegistro = (empresaId: string, servidorId: string, emisor: string) => `mcp-registro:${empresaId}:${servidorId}:${emisor}`;
