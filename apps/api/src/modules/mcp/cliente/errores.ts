import type { Codigo } from '@capaz/shared';
import {
  AuthorizationServerMismatchError,
  InsecureTokenEndpointError,
  InsufficientScopeError,
  IssuerMismatchError,
  OAuthError,
  OAuthErrorCode,
  ProtocolError,
  RegistrationRejectedError,
  SdkError,
  SdkErrorCode,
  UnauthorizedError,
} from '@modelcontextprotocol/client';
import { PeticionFallida, type CodigoDeFallo } from '../../../core/conectores/pedir.js';
import { ServidorInvalido } from '../domain/catalogo.js';
import { OAuthNoValido } from '../domain/reglas-oauth.js';

// Un solo tipo de error para todo el cliente MCP, con un código fijo y un mensaje en español. Nunca lleva la URL,
// el token ni texto del servidor externo (que es contenido no confiable): a lo sumo un `detalle` corto y saneado.

export const MENSAJES_MCP = {
  cuenta_sin_conectar: 'No hay una cuenta conectada a ese servidor. Conéctala desde «Mis conexiones».',
  cuenta_por_reconectar: 'La conexión venció o fue revocada. Vuelve a conectar la cuenta.',
  servidor_no_disponible: 'El servidor externo no respondió como se esperaba. Intenta de nuevo en unos minutos.',
  tiempo_agotado: 'El servidor externo tardó demasiado en responder.',
  respuesta_muy_grande: 'La respuesta del servidor externo es demasiado grande.',
  destino_no_permitido: 'La dirección del servidor externo no está permitida.',
  redireccion_no_permitida: 'El servidor externo intentó redirigir la petición; no se sigue.',
  entrada_requerida_no_soportada: 'El servidor pidió datos adicionales a mitad de la operación; Capaz no los entrega. Repite la operación con todos los datos.',
  operacion_no_disponible: 'Ese servidor no ofrece esa operación.',
  operacion_apagada: 'Esa operación está apagada hasta que un administrador la revise.',
  argumentos_invalidos: 'Los datos no cumplen lo que pide la operación.',
  permiso_insuficiente: 'La cuenta conectada no tiene permiso para esa operación.',
  oauth_no_valido: 'El servidor de autorización no cumple lo necesario para conectarse de forma segura.',
  emisor_no_coincide: 'La respuesta de autorización no viene del servidor esperado: se descartó.',
  estado_invalido: 'La autorización no corresponde a ninguna conexión en curso.',
  autorizacion_vencida: 'La autorización tardó demasiado. Vuelve a conectar.',
  autorizacion_rechazada: 'La autorización fue rechazada o cancelada.',
  autorizacion_incompleta: 'La autorización volvió sin código.',
  tipo_de_token_no_soportado: 'El servidor entregó un tipo de acceso que Capaz no maneja.',
  registro_rechazado: 'El servidor de autorización no aceptó registrar a Capaz como cliente.',
  servidor_invalido: 'La dirección del servidor no es válida.',
  protocolo: 'El servidor externo respondió algo que no sigue el protocolo MCP.',
  cancelada: 'La operación con el servidor externo se canceló.',
  error_interno: 'Falló la conexión con el servidor externo por un error interno.',
} as const;

export type CodigoMcp = keyof typeof MENSAJES_MCP;

export class ErrorMcp extends Error {
  constructor(
    readonly codigo: CodigoMcp,
    /** Corto y saneado (p. ej. el motivo técnico); para registros. */
    readonly detalle?: string,
    opciones?: ErrorOptions,
  ) {
    super(MENSAJES_MCP[codigo], opciones);
    this.name = 'ErrorMcp';
  }
}

const DE_PETICION: Record<CodigoDeFallo, CodigoMcp> = {
  destino_no_permitido: 'destino_no_permitido',
  host_no_permitido: 'destino_no_permitido',
  redireccion_no_permitida: 'redireccion_no_permitida',
  tiempo_agotado: 'tiempo_agotado',
  respuesta_muy_grande: 'respuesta_muy_grande',
  cuerpo_muy_grande: 'argumentos_invalidos',
  codificacion_no_soportada: 'protocolo',
  respuesta_invalida: 'protocolo',
  error_de_red: 'servidor_no_disponible',
  cancelada: 'cancelada',
};

const DE_SDK: Partial<Record<SdkErrorCode, CodigoMcp>> = {
  [SdkErrorCode.UnsupportedResultType]: 'entrada_requerida_no_soportada',
  [SdkErrorCode.InputRequiredRoundsExceeded]: 'entrada_requerida_no_soportada',
  [SdkErrorCode.RequestTimeout]: 'tiempo_agotado',
  [SdkErrorCode.ClientHttpAuthentication]: 'cuenta_por_reconectar',
  [SdkErrorCode.ClientHttpForbidden]: 'permiso_insuficiente',
  [SdkErrorCode.InvalidResult]: 'protocolo',
  [SdkErrorCode.ClientHttpUnexpectedContent]: 'protocolo',
  [SdkErrorCode.ListPaginationExceeded]: 'protocolo',
};

/** Solo un código OAuth con forma de código (lo manda el servidor: es texto no confiable). */
const codigoSeguro = (c: string): string => (/^[a-z_]{1,40}$/.test(c) ? c : 'otro');

function deOAuth(e: OAuthError): ErrorMcp {
  if (e.code === OAuthErrorCode.InvalidGrant) return new ErrorMcp('cuenta_por_reconectar', 'invalid_grant', { cause: e });
  if (e.code === OAuthErrorCode.AccessDenied) return new ErrorMcp('autorizacion_rechazada', undefined, { cause: e });
  if (e.code === OAuthErrorCode.TemporarilyUnavailable || e.code === OAuthErrorCode.ServerError) return new ErrorMcp('servidor_no_disponible', codigoSeguro(e.code), { cause: e });
  return new ErrorMcp('oauth_no_valido', codigoSeguro(String(e.code)), { cause: e });
}

/** Traduce un error del SDK (o propio) sin mirar el error de afuera hacia adentro. */
function deUno(e: unknown): ErrorMcp | null {
  if (e instanceof OAuthNoValido) return new ErrorMcp(e.motivo === 'emisor_inesperado' || e.motivo === 'emisor_reservado' ? 'emisor_no_coincide' : 'oauth_no_valido', e.motivo, { cause: e });
  if (e instanceof ServidorInvalido) return new ErrorMcp('servidor_invalido', undefined, { cause: e });
  if (e instanceof IssuerMismatchError || e instanceof AuthorizationServerMismatchError) return new ErrorMcp('emisor_no_coincide', undefined, { cause: e });
  if (e instanceof InsufficientScopeError) return new ErrorMcp('permiso_insuficiente', undefined, { cause: e });
  if (e instanceof RegistrationRejectedError) return new ErrorMcp('registro_rechazado', String(e.status), { cause: e });
  if (e instanceof InsecureTokenEndpointError) return new ErrorMcp('oauth_no_valido', 'endpoint_inseguro', { cause: e });
  if (e instanceof OAuthError) return deOAuth(e);
  if (e instanceof UnauthorizedError) return new ErrorMcp('cuenta_por_reconectar', undefined, { cause: e });
  if (e instanceof SdkError) {
    const c = DE_SDK[e.code];
    return new ErrorMcp(c ?? 'servidor_no_disponible', e.code, { cause: e });
  }
  if (e instanceof ProtocolError) return new ErrorMcp('protocolo', String(e.code), { cause: e });
  return null;
}

function cadenaDeCausas(error: unknown): unknown[] {
  const cadena: unknown[] = [];
  let actual: unknown = error;
  while (actual !== undefined && actual !== null && cadena.length < 8 && !cadena.includes(actual)) {
    cadena.push(actual);
    actual = actual instanceof Error ? actual.cause : undefined;
  }
  return cadena;
}

/**
 * Cualquier error del cliente → `ErrorMcp`. Primero lo propio a cualquier profundidad (un `ErrorMcp` lanzado al dar el
 * token, o el fallo de la petición segura que el SDK envolvió); luego el primero que el SDK permita reconocer.
 */
export function aErrorMcp(error: unknown): ErrorMcp {
  const cadena = cadenaDeCausas(error);
  const propio = cadena.find((e) => e instanceof ErrorMcp);
  if (propio) return propio as ErrorMcp;
  const peticion = cadena.find((e) => e instanceof PeticionFallida) as PeticionFallida | undefined;
  if (peticion) return new ErrorMcp(DE_PETICION[peticion.codigo], peticion.codigo, { cause: peticion });
  for (const e of cadena) {
    const traducido = deUno(e);
    if (traducido) return traducido;
  }
  return new ErrorMcp('error_interno', undefined, { cause: error });
}

/** Código del catálogo único de `@capaz/shared` para responder desde una herramienta (bloque B). */
export function codigoDeRespuesta(c: CodigoMcp): Codigo {
  switch (c) {
    case 'argumentos_invalidos':
      return 'argumentos_invalidos';
    case 'operacion_no_disponible':
      return 'no_encontrado';
    case 'operacion_apagada':
    case 'permiso_insuficiente':
    case 'destino_no_permitido':
      return 'sin_permiso';
    case 'cuenta_sin_conectar':
    case 'cuenta_por_reconectar':
    case 'estado_invalido':
    case 'autorizacion_vencida':
    case 'autorizacion_rechazada':
    case 'autorizacion_incompleta':
    case 'emisor_no_coincide':
      return 'conflicto';
    case 'servidor_no_disponible':
    case 'tiempo_agotado':
    case 'cancelada':
      return 'sin_conexion';
    case 'servidor_invalido':
      return 'solicitud_invalida';
    default:
      return 'error_interno';
  }
}
