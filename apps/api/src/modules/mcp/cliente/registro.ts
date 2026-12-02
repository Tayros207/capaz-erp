import { registerClient, validateClientMetadataUrl, type FetchLike, type OAuthClientInformationFull, type OAuthClientMetadata } from '@modelcontextprotocol/client';
import { documentoDeCliente, elegirRegistro, identificadorValido, metadatosParaElSdk, METODOS_DE_TOKEN, type MetadatosDelEmisor } from '../domain/reglas-oauth.js';
import { ErrorMcp } from './errores.js';

// Capaz registrado como cliente OAuth ante un emisor: Client ID Metadata Document (si el emisor lo anuncia y Capaz
// publica su documento) o, si no, registro dinámico. Uno por emisor y dirección de retorno, y se reusa (Notion avisa
// que registrarse de nuevo deja huérfanas las conexiones previas). Lo que devuelve el emisor tiene topes (auditoría A5).

/** Capaz registrado como cliente ante UN emisor. Se cifra (puede traer `clientSecret`). */
export type RegistroDeCliente = {
  emisor: string;
  redirectUri: string;
  origen: 'cimd' | 'dinamico';
  clientId: string;
  clientSecret: string | null;
  metodoDeToken: string | null;
};

/** Registros de Capaz por emisor (bloque B: `core.mcp_registros`, cifrado). */
export interface AlmacenDeRegistros {
  leer(emisor: string, redirectUri: string): Promise<RegistroDeCliente | null>;
  guardar(registro: RegistroDeCliente): Promise<void>;
}

export type ConfigDeCliente = {
  nombre: string;
  /** La ruta `/conecta/retorno` del despliegue. */
  redirectUri: string;
  /** URL pública del documento de metadatos de Capaz (CIMD); `null` = solo registro dinámico. */
  urlDeMetadatos: string | null;
  sitio?: string;
};

export const infoDeCliente = (r: RegistroDeCliente): OAuthClientInformationFull => ({
  client_id: r.clientId,
  redirect_uris: [r.redirectUri],
  ...(r.clientSecret !== null && { client_secret: r.clientSecret }),
  ...(r.metodoDeToken !== null && { token_endpoint_auth_method: r.metodoDeToken }),
});

async function registrar(m: MetadatosDelEmisor, config: ConfigDeCliente, fetchFn: FetchLike): Promise<RegistroDeCliente> {
  const base = { emisor: m.emisor, redirectUri: config.redirectUri };
  if (elegirRegistro(m, config.urlDeMetadatos) === 'cimd') {
    validateClientMetadataUrl(config.urlDeMetadatos!);
    return { ...base, origen: 'cimd', clientId: config.urlDeMetadatos!, clientSecret: null, metodoDeToken: 'none' };
  }
  const documento = documentoDeCliente({ nombre: config.nombre, redirectUri: config.redirectUri, sitio: config.sitio }) as OAuthClientMetadata;
  const r = await registerClient(m.emisor, { metadata: metadatosParaElSdk(m), clientMetadata: documento, fetchFn });
  if (!identificadorValido(r.client_id) || (r.client_secret !== undefined && !identificadorValido(r.client_secret))) throw new ErrorMcp('registro_rechazado', 'identificador_invalido');
  const metodo = r.token_endpoint_auth_method !== undefined && METODOS_DE_TOKEN.includes(r.token_endpoint_auth_method) ? r.token_endpoint_auth_method : null;
  return { ...base, origen: 'dinamico', clientId: r.client_id, clientSecret: r.client_secret ?? null, metodoDeToken: metodo };
}

export async function obtenerRegistro(m: MetadatosDelEmisor, config: ConfigDeCliente, registros: AlmacenDeRegistros, fetchFn: FetchLike): Promise<RegistroDeCliente> {
  const guardado = await registros.leer(m.emisor, config.redirectUri);
  if (guardado && guardado.emisor === m.emisor && guardado.redirectUri === config.redirectUri) return guardado;
  const nuevo = await registrar(m, config, fetchFn);
  await registros.guardar(nuevo);
  return nuevo;
}
