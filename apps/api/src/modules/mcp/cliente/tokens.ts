import type { AuthProvider } from '@modelcontextprotocol/client';
import { debeRefrescar } from '../domain/reglas-oauth.js';
import { aErrorMcp, ErrorMcp } from './errores.js';
import type { CredencialesMcp } from './oauth.js';

// El token de acceso de una cuenta para el transporte MCP (interfaz `AuthProvider` del SDK: `token()` antes de cada
// petición y `onUnauthorized()` ante un 401, tras el cual el transporte reintenta UNA vez).
//
// Refresco con rotación (Notion: cada refresco entrega un token de refresco nuevo y reusar uno viejo fuera de un
// margen breve revoca TODA la conexión). Por eso:
//  1. Se refresca bajo el CANDADO de la cuenta, en una transacción PROPIA (no la de la herramienta), releyendo dentro.
//     Si otro proceso ya refrescó (la versión cambió), se usa lo suyo sin ir a la red: dos refrescos a la vez hacen uno.
//  2. Lo nuevo se GUARDA y se CONFIRMA (commit) antes de usarlo: si la confirmación falla, no se usa.
//  3. En el mismo proceso, dos llamadas de la misma cuenta comparten un solo refresco en curso.
//  4. Un rechazo definitivo (`invalid_grant`) deja la cuenta en «reconectar», en su propia transacción.

export type CredencialesVersionadas = { credenciales: CredencialesMcp; version: number };

/**
 * Persistencia de las credenciales de UNA cuenta (bloque B, sobre `core.mcp_cuentas`, cifrado con `aadDeCuenta`).
 */
export interface AlmacenDeCredenciales {
  /** Identifica la cuenta en este proceso (p. ej. `empresaId:cuentaId`). */
  readonly clave: string;
  /** Lectura sin candado (la de la herramienta). `null` si la cuenta no tiene credenciales o no está activa. */
  leer(): Promise<CredencialesVersionadas | null>;
  /**
   * En una transacción PROPIA: toma el candado de la fila (`select … for update`), relee y llama a `fn` con lo vigente.
   * Si `fn` devuelve credenciales, se guardan con `version + 1` y la transacción se CONFIRMA antes de resolver, que
   * devuelve lo guardado con su versión nueva. Si `fn` devuelve `null`, no se escribe nada y devuelve lo releído.
   * Si `fn` lanza, se revierte y el error sale tal cual.
   */
  bajoCandado(fn: (vigente: CredencialesVersionadas | null) => Promise<CredencialesMcp | null>): Promise<CredencialesVersionadas | null>;
  /** En una transacción PROPIA: deja la cuenta en «reconectar» con el motivo (código corto, sin secretos). */
  marcarParaReconectar(motivo: string): Promise<void>;
}

export type DependenciasDeToken = {
  almacen: AlmacenDeCredenciales;
  /** La URL del servidor de ESTA conexión: credenciales de otro servidor nunca se entregan. */
  servidorUrl: string;
  /** Normalmente `(c) => refrescarCredenciales(c, red)`. */
  refrescar: (c: CredencialesMcp) => Promise<CredencialesMcp>;
  ahora?: () => number;
};

/** Refrescos en curso por cuenta, en este proceso. */
const enCurso = new Map<string, Promise<CredencialesVersionadas>>();

const sinFragmento = (u: string): string => {
  try {
    const url = new URL(u);
    url.hash = '';
    return url.href;
  } catch {
    return '';
  }
};

export class ProveedorDeToken implements AuthProvider {
  private vigente: CredencialesVersionadas | null = null;

  constructor(private readonly d: DependenciasDeToken) {}

  private ahora(): number {
    return (this.d.ahora ?? Date.now)();
  }

  async token(): Promise<string | undefined> {
    this.vigente ??= await this.d.almacen.leer();
    if (!this.vigente) throw new ErrorMcp('cuenta_sin_conectar');
    if (sinFragmento(this.vigente.credenciales.servidorUrl) !== sinFragmento(this.d.servidorUrl)) throw new ErrorMcp('cuenta_sin_conectar', 'otro_servidor');
    if (debeRefrescar(this.vigente.credenciales.expiraEn, this.ahora())) await this.refrescar(false);
    return this.vigente.credenciales.accessToken;
  }

  /**
   * Espera, sin fallar, el refresco de esta cuenta que siga en curso en este proceso. Lo llama `conConexionMcp` al
   * salir (aunque la llamada se haya vencido o cancelado): un refresco ya pedido debe terminar de confirmarse, o el
   * token rotado se perdería.
   */
  async esperarRefresco(): Promise<void> {
    await enCurso.get(this.d.almacen.clave)?.catch(() => {});
  }

  /** El servidor rechazó el acceso: refrescar (o tomar el que otro ya refrescó) y el transporte reintenta una vez. */
  async onUnauthorized(): Promise<void> {
    await this.refrescar(true);
  }

  private async refrescar(forzado: boolean): Promise<void> {
    const vista = this.vigente?.version ?? -1;
    const clave = this.d.almacen.clave;
    let promesa = enCurso.get(clave);
    if (!promesa) {
      promesa = this.refrescarBajoCandado(vista, forzado).finally(() => enCurso.delete(clave));
      enCurso.set(clave, promesa);
    }
    this.vigente = await promesa;
  }

  private async refrescarBajoCandado(vista: number, forzado: boolean): Promise<CredencialesVersionadas> {
    let rechazado: ErrorMcp | null = null;
    let r: CredencialesVersionadas | null;
    try {
      r = await this.d.almacen.bajoCandado(async (actual) => {
        if (!actual) throw new ErrorMcp('cuenta_sin_conectar');
        // Otro proceso ya refrescó desde que leímos: usar lo suyo (si no está por vencer, o si fue por un 401).
        if (actual.version !== vista && (forzado || !debeRefrescar(actual.credenciales.expiraEn, this.ahora()))) return null;
        try {
          return await this.d.refrescar(actual.credenciales);
        } catch (error) {
          const e = aErrorMcp(error);
          if (e.codigo === 'cuenta_por_reconectar') rechazado = e;
          throw e;
        }
      });
    } catch (error) {
      if (rechazado) await this.d.almacen.marcarParaReconectar((rechazado as ErrorMcp).detalle ?? 'refresco_rechazado').catch(() => {});
      throw aErrorMcp(error);
    }
    if (!r) throw new ErrorMcp('cuenta_sin_conectar');
    return r;
  }
}
