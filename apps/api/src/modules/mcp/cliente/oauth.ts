import {
  discoverOAuthServerInfo,
  exchangeAuthorization,
  refreshAuthorization,
  startAuthorization,
  validateAuthorizationResponseIssuer,
  type AuthorizationServerMetadata,
  type OAuthTokens,
} from '@modelcontextprotocol/client';
import { hostsDelCatalogo, type ServidorDeCatalogo } from '../domain/catalogo.js';
import { TIEMPO_DE_AUTORIZACION_MS, TIEMPO_TOTAL_OAUTH_MS } from '../domain/limites.js';
import {
  alcanceValido,
  estadoCoincide,
  hashDeEstado,
  metadatosParaElSdk,
  nuevoEstado,
  recursoPara,
  tokenValido,
  validarMetadatosDelEmisor,
  validarUrlDeRetorno,
  vencimiento,
  verificarEmisor,
  OAuthNoValido,
  type MetadatosDelEmisor,
} from '../domain/reglas-oauth.js';
import { aErrorMcp, ErrorMcp } from './errores.js';
import { crearFetchSeguro, type PoliticaDeRed } from './fetch-seguro.js';
import { conTope, unirSenales } from './limite.js';
import { infoDeCliente, obtenerRegistro, type AlmacenDeRegistros, type ConfigDeCliente, type RegistroDeCliente } from './registro.js';

export type { AlmacenDeRegistros, ConfigDeCliente, RegistroDeCliente } from './registro.js';

// OAuth del cliente MCP por persona: descubrimiento (RFC 9728 + 8414, con el `iss` de los metadatos comprobado por
// el SDK), comprobación del EMISOR (el de su catálogo; uno a medida no puede usar el de un servicio del catálogo),
// registro de Capaz como cliente (`registro.ts`), autorización con PKCE S256 + `state` de un solo uso + `resource`,
// canje con `iss` (RFC 9207) y refresco. Cada operación tiene tope de tiempo TOTAL y señal. Toda la red sale por
// `crearFetchSeguro`; nada aquí toca la base: la persistencia la da quien llama (bloque B).

/** Lo que dura una autorización en curso (de «Conectar» a la vuelta del navegador). Se guarda CIFRADO. */
export type PendienteDeAutorizacion = {
  version: 1;
  estadoHash: string;
  verificador: string;
  servidorUrl: string;
  recurso: string;
  alcance: string | null;
  redirectUri: string;
  metadatos: MetadatosDelEmisor;
  cliente: RegistroDeCliente;
  expiraEn: number;
};

/** Credenciales de una cuenta. Se guardan CIFRADAS y nunca salen en respuestas, auditoría ni registros. */
export type CredencialesMcp = {
  version: 1;
  accessToken: string;
  refreshToken: string | null;
  /** Epoch en ms; `null` si el servidor no dijo cuándo vence. */
  expiraEn: number | null;
  alcance: string | null;
  recurso: string;
  servidorUrl: string;
  /** Los del momento de conectar: al refrescar NO se vuelve a descubrir (un servidor no puede desviar el refresco). */
  metadatos: MetadatosDelEmisor;
  cliente: RegistroDeCliente;
};

/** El servidor a conectar: su URL, sus hosts y su entrada de catálogo (`null` si es a medida). */
export type ServidorParaOAuth = {
  url: URL;
  hostsPermitidos: readonly string[] | null;
  catalogo: Pick<ServidorDeCatalogo, 'emisor'> | null;
  /** Servidor a medida: el emisor que el administrador aprobó al agregarlo. Si anuncia otro, no se conecta. */
  emisorFijado?: string | null;
};

/** Tope total (nunca más que `TIEMPO_TOTAL_OAUTH_MS`) y señal de cancelación de una operación OAuth. */
export type TopeOAuth = { tiempoMs?: number; senal?: AbortSignal };

/** Corre `fn` con tope total; toda su red lleva la señal del tope. Cualquier error sale como `ErrorMcp`. */
async function conTopeOAuth<T>(o: TopeOAuth, red: PoliticaDeRed, fn: (red: PoliticaDeRed) => Promise<T>): Promise<T> {
  try {
    const tiempoMs = Math.min(o.tiempoMs ?? TIEMPO_TOTAL_OAUTH_MS, TIEMPO_TOTAL_OAUTH_MS);
    return await conTope({ tiempoMs, senal: o.senal }, (senal) => fn({ ...red, senal: unirSenales(red.senal, senal) }));
  } catch (error) {
    throw aErrorMcp(error);
  }
}

async function descubrir(servidor: ServidorParaOAuth, red: PoliticaDeRed, hostsReservados: readonly string[]) {
  const fetchFn = crearFetchSeguro(red, { tipo: 'oauth' });
  const info = await discoverOAuthServerInfo(servidor.url, { fetchFn });
  if (!info.authorizationServerMetadata) throw new ErrorMcp('oauth_no_valido', 'sin_metadatos');
  const metadatos = validarMetadatosDelEmisor(info.authorizationServerMetadata, { permitirLocales: red.permitirLocales, hostsPermitidos: red.hostsPermitidos ?? null });
  // Antes de registrarse o de mandar a la persona a ninguna parte.
  // Sin entrada de catálogo (también si falta el campo), se trata como servidor a medida: lo más estricto.
  verificarEmisor(metadatos, { emisorEsperado: servidor.catalogo?.emisor ?? null, deCatalogo: Boolean(servidor.catalogo), hostsReservados });
  if (servidor.emisorFijado && metadatos.emisor !== servidor.emisorFijado) throw new OAuthNoValido('emisor_inesperado');
  return { fetchFn, crudos: info.authorizationServerMetadata, metadatos, recurso: recursoPara(servidor.url, info.resourceMetadata?.resource) };
}

/**
 * Solo averigua (con las mismas comprobaciones, sin registrar nada) con qué emisor OAuth se iniciaría sesión en un
 * servidor: es lo que el administrador ve y aprueba al agregarlo, y lo que queda fijado.
 */
export async function descubrirEmisor(e: { servidor: ServidorParaOAuth; red: Omit<PoliticaDeRed, 'hostsPermitidos'>; hostsReservados?: readonly string[] } & TopeOAuth): Promise<string> {
  return conTopeOAuth(e, { ...e.red, hostsPermitidos: e.servidor.hostsPermitidos }, async (red) => (await descubrir(e.servidor, red, e.hostsReservados ?? hostsDelCatalogo())).metadatos.emisor);
}

/**
 * Empieza la conexión de una persona: devuelve la URL a la que se manda su navegador, el EMISOR (para mostrarle con
 * quién va a autorizar) y lo pendiente, que quien llama guarda cifrado con `estadoHash` como clave de un solo uso.
 * El `state` en claro solo viaja en la URL.
 */
export async function prepararAutorizacion(
  e: {
    servidor: ServidorParaOAuth;
    config: ConfigDeCliente;
    registros: AlmacenDeRegistros;
    red: Omit<PoliticaDeRed, 'hostsPermitidos'>;
    alcance?: string;
    ahora?: number;
    /** Hosts que un servidor a medida no puede usar como emisor. Por defecto, los del catálogo. */
    hostsReservados?: readonly string[];
  } & TopeOAuth,
): Promise<{ urlDeAutorizacion: string; emisor: string; pendiente: PendienteDeAutorizacion }> {
  if (e.alcance !== undefined && !alcanceValido(e.alcance)) throw new ErrorMcp('oauth_no_valido', 'alcance');
  return conTopeOAuth(e, { ...e.red, hostsPermitidos: e.servidor.hostsPermitidos }, async (red) => {
    validarUrlDeRetorno(e.config.redirectUri, red.permitirLocales);
    const d = await descubrir(e.servidor, red, e.hostsReservados ?? hostsDelCatalogo());
    const cliente = await obtenerRegistro(d.metadatos, e.config, e.registros, d.fetchFn);
    const estado = nuevoEstado();
    const inicio = { metadata: d.crudos, clientInformation: infoDeCliente(cliente), redirectUrl: e.config.redirectUri, scope: e.alcance, state: estado, resource: d.recurso };
    const { authorizationUrl, codeVerifier } = await startAuthorization(d.metadatos.emisor, inicio);
    // Que la persona vea siempre la pantalla de permiso (la guía de Notion lo pide; un emisor que no lo conozca lo ignora).
    if (!authorizationUrl.searchParams.has('prompt')) authorizationUrl.searchParams.set('prompt', 'consent');
    const pendiente: PendienteDeAutorizacion = {
      version: 1,
      estadoHash: hashDeEstado(estado),
      verificador: codeVerifier,
      servidorUrl: e.servidor.url.href,
      recurso: d.recurso,
      alcance: e.alcance ?? null,
      redirectUri: e.config.redirectUri,
      metadatos: d.metadatos,
      cliente,
      expiraEn: (e.ahora ?? Date.now()) + TIEMPO_DE_AUTORIZACION_MS,
    };
    return { urlDeAutorizacion: authorizationUrl.href, emisor: d.metadatos.emisor, pendiente };
  });
}

/** Los parámetros con que vuelve el navegador (`/conecta/retorno?code=…&state=…&iss=…`). Lo demás se ignora. */
export type RetornoDeAutorizacion = { code?: string; state?: string; iss?: string; error?: string };

type Base = Pick<CredencialesMcp, 'recurso' | 'servidorUrl' | 'metadatos' | 'cliente'>;

function credencialesDesde(t: OAuthTokens, base: Base, alcance: string | null, ahora: number): CredencialesMcp {
  // Solo Bearer: un token DPoP necesitaría firmar cada petición y no se maneja.
  if (t.token_type.toLowerCase() !== 'bearer') throw new ErrorMcp('tipo_de_token_no_soportado');
  if (!tokenValido(t.access_token) || (t.refresh_token !== undefined && !tokenValido(t.refresh_token))) throw new ErrorMcp('protocolo', 'token_invalido');
  // Un alcance con texto que no es de RFC 6749 se descarta (lo manda el emisor: es texto no confiable).
  const deVuelta = t.scope === undefined ? alcance : alcanceValido(t.scope) ? t.scope : null;
  return { version: 1, ...base, accessToken: t.access_token, refreshToken: t.refresh_token ?? null, expiraEn: vencimiento(t.expires_in, ahora), alcance: deVuelta };
}

/** Revisa la vuelta del navegador en el orden seguro: vencimiento, `state`, `iss` (antes de leer nada más), error, código. */
function revisarRetorno(p: PendienteDeAutorizacion, r: RetornoDeAutorizacion, ahora: number): string {
  if (ahora > p.expiraEn) throw new ErrorMcp('autorizacion_vencida');
  if (!estadoCoincide(r.state, p.estadoHash)) throw new ErrorMcp('estado_invalido');
  validateAuthorizationResponseIssuer({ iss: r.iss, expectedIssuer: p.metadatos.emisor, issParameterSupported: p.metadatos.issSoportado });
  // `error_description` lo controla quien responde: nunca se lee ni se muestra.
  if (r.error) throw new ErrorMcp('autorizacion_rechazada');
  if (!r.code) throw new ErrorMcp('autorizacion_incompleta');
  return r.code;
}

/**
 * Termina la conexión. `pendiente` ya debe venir CONSUMIDA por quien llama (marcada como usada en la misma operación
 * que la leyó, por `estadoHash`): así un `state` no sirve dos veces aunque lleguen dos vueltas a la vez.
 */
export async function completarAutorizacion(e: { pendiente: PendienteDeAutorizacion; retorno: RetornoDeAutorizacion; red: PoliticaDeRed; ahora?: number } & TopeOAuth): Promise<CredencialesMcp> {
  const ahora = e.ahora ?? Date.now();
  const p = e.pendiente;
  return conTopeOAuth(e, e.red, async (red) => {
    const code = revisarRetorno(p, e.retorno, ahora);
    const tokens = await exchangeAuthorization(p.metadatos.emisor, {
      metadata: metadatosParaElSdk(p.metadatos) as AuthorizationServerMetadata,
      clientInformation: infoDeCliente(p.cliente),
      authorizationCode: code,
      iss: e.retorno.iss,
      codeVerifier: p.verificador,
      redirectUri: p.redirectUri,
      resource: p.recurso,
      fetchFn: crearFetchSeguro(red, { tipo: 'oauth' }),
    });
    return credencialesDesde(tokens, { recurso: p.recurso, servidorUrl: p.servidorUrl, metadatos: p.metadatos, cliente: p.cliente }, p.alcance, ahora);
  });
}

/**
 * Pide un acceso nuevo con el token de refresco. Con rotación (Notion), el token de refresco viejo deja de servir:
 * el resultado hay que GUARDARLO Y CONFIRMARLO antes de usarlo (eso lo hace `tokens.ts` bajo el candado de la cuenta).
 */
export async function refrescarCredenciales(c: CredencialesMcp, red: PoliticaDeRed, o: TopeOAuth & { ahora?: number } = {}): Promise<CredencialesMcp> {
  if (!c.refreshToken) throw new ErrorMcp('cuenta_por_reconectar', 'sin_refresco');
  const refreshToken = c.refreshToken;
  return conTopeOAuth(o, red, async (r) => {
    const tokens = await refreshAuthorization(c.metadatos.emisor, {
      metadata: metadatosParaElSdk(c.metadatos) as AuthorizationServerMetadata,
      clientInformation: infoDeCliente(c.cliente),
      refreshToken,
      resource: c.recurso,
      fetchFn: crearFetchSeguro(r, { tipo: 'oauth' }),
    });
    return credencialesDesde(tokens, { recurso: c.recurso, servidorUrl: c.servidorUrl, metadatos: c.metadatos, cliente: c.cliente }, c.alcance, o.ahora ?? Date.now());
  });
}
