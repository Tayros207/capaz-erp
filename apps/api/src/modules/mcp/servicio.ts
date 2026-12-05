import { AsyncResource } from 'node:async_hooks';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { LimitadorDeFallos } from '../../core/conectores/limitador.js';
import type { Cifrador } from '../../core/conectores/cifrado.js';
import { CIFRADOR } from '../../core/conectores/tokens.js';
import { CONFIG, type Config } from '../../infra/config/config.js';
import type { ContextoDeEmpresa, Transaccion } from '../../infra/database/con-empresa.js';
import { DatabaseService } from '../../infra/database/database.service.js';
import type { ConfigDeCliente } from './cliente/registro.js';
import { ErrorMcp } from './cliente/errores.js';
import {
  MAX_CONEXIONES_POR_VENTANA,
  MAX_DESCUBRIMIENTOS_POR_VENTANA,
  MAX_REFRESCOS_POR_VENTANA,
  MAX_SIMULTANEAS,
  VENTANA_DE_INTENTOS_MS,
} from './domain/limites.js';
import { LlamadasSimultaneas } from './domain/simultaneas.js';

/** Dónde publica Capaz su documento de cliente OAuth (CIMD). */
export const RUTA_DEL_DOCUMENTO_DE_CLIENTE = '/api/v1/mcp/cliente-oauth.json';
/** La ruta de la web a la que vuelve el navegador después de «Permitir». */
export const RUTA_DE_RETORNO = '/conecta/retorno';
export const NOMBRE_DEL_CLIENTE = 'Capaz ERP';

export type ConfigDeMcp = Pick<Config, 'MCP_CLIENTE' | 'MCP_TIEMPO_MS' | 'PERMITIR_DESTINOS_LOCALES' | 'ORIGENES_PERMITIDOS' | 'BETTER_AUTH_URL'>;

/** Cuenta intentos (salgan bien o mal) en una ventana móvil, en memoria de este proceso. */
export class TopeDeIntentos {
  private readonly cuenta: LimitadorDeFallos;

  constructor(maximo: number, ventanaMs: number = VENTANA_DE_INTENTOS_MS) {
    this.cuenta = new LimitadorDeFallos(maximo, ventanaMs);
  }

  intentar(clave: string): boolean {
    if (this.cuenta.bloqueado(clave)) return false;
    this.cuenta.registrar(clave);
    return true;
  }
}

/** Lo que comparten las herramientas del módulo: configuración, cifrado, otra transacción y topes. */
@Injectable()
export class ServicioMcp {
  /** Recurso creado fuera de toda transacción: ejecutar con él da un contexto limpio (otra conexión). */
  private readonly fuera = new AsyncResource('capaz-mcp');
  readonly simultaneas = new LlamadasSimultaneas(MAX_SIMULTANEAS);
  readonly conexiones = new TopeDeIntentos(MAX_CONEXIONES_POR_VENTANA);
  readonly refrescos = new TopeDeIntentos(MAX_REFRESCOS_POR_VENTANA);
  readonly descubrimientos = new TopeDeIntentos(MAX_DESCUBRIMIENTOS_POR_VENTANA);

  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(CONFIG) private readonly config: ConfigDeMcp,
    @Optional() @Inject(CIFRADOR) readonly cifrador: Cifrador | null,
  ) {}

  /** El interruptor global (`MCP_CLIENTE`). */
  get encendido(): boolean {
    return this.config.MCP_CLIENTE === 'activa';
  }

  get tiempoMs(): number {
    return this.config.MCP_TIEMPO_MS;
  }

  get permitirLocales(): boolean {
    return this.config.PERMITIR_DESTINOS_LOCALES;
  }

  exigirCifrador(): Cifrador {
    if (!this.cifrador) throw new ErrorMcp('error_interno', 'sin_clave_de_cifrado');
    return this.cifrador;
  }

  /** Una transacción PROPIA (otra conexión) que se confirma al volver, pase lo que pase con la de la herramienta. */
  enOtraTransaccion<T>(ctx: ContextoDeEmpresa, fn: (tx: Transaccion) => Promise<T>): Promise<T> {
    const quien = { empresaId: ctx.empresaId, usuarioId: ctx.usuarioId };
    return this.fuera.runInAsyncScope(() => this.db.conEmpresa(quien, fn));
  }

  /** La red que vale para un servidor: los hosts permitidos salen SIEMPRE del servidor resuelto. */
  red(hostsPermitidos: readonly string[] | null) {
    return { permitirLocales: this.permitirLocales, hostsPermitidos };
  }

  sitio(): string {
    return this.config.ORIGENES_PERMITIDOS[0]!;
  }

  direccionDelDocumento(): string {
    return new URL(RUTA_DEL_DOCUMENTO_DE_CLIENTE, this.config.BETTER_AUTH_URL).href;
  }

  configDeCliente(): ConfigDeCliente {
    const documento = this.direccionDelDocumento();
    return {
      nombre: NOMBRE_DEL_CLIENTE,
      redirectUri: new URL(RUTA_DE_RETORNO, this.sitio()).href,
      // El documento de cliente exige https: en local solo queda el registro dinámico.
      urlDeMetadatos: documento.startsWith('https://') ? documento : null,
      sitio: this.sitio(),
    };
  }
}
