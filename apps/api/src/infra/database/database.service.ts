import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import { CONFIG, type Config } from '../config/config.js';
import { crearConEmpresa, type AlConfirmarEventos, type BaseDeDatos, type ConEmpresa } from './con-empresa.js';

export type DatabaseStatus = 'up' | 'down';

/**
 * Lo más que se espera una conexión: un lugar libre en el grupo o abrir una nueva. Sin tope, una petición que retiene una
 * conexión y pide otra con el grupo lleno esperaba para siempre (y con ella todas las demás). Alcanza para despertar Neon
 * tras la pausa por inactividad (arranque en frío de segundos) y corta un grupo agotado con un error en vez de colgarlo.
 */
export const ESPERA_DE_CONEXION_MS = 15_000;

// Grupos de conexiones (`pg.Pool`, TCP normal: el servidor corre permanente). `pg` solo se importa
// aquí (prueba de arquitectura). Tres grupos, tres roles (ADR-011):
//   aplicacion → capaz_app (negocio, bajo RLS)   · siempre
//   auth       → capaz_auth (Better Auth)        · siempre
//   sistema    → capaz_sistema (plataforma)      · siempre
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  readonly aplicacion: pg.Pool;
  readonly auth: pg.Pool;
  readonly sistema: pg.Pool;
  readonly db: BaseDeDatos;
  readonly conEmpresa: ConEmpresa;
  /** Lo pone el relevo cuando no hay proceso permanente: entrega lo emitido al confirmarse la transacción. */
  alConfirmarEventos?: AlConfirmarEventos;

  constructor(@Inject(CONFIG) config: Config) {
    const espera = { connectionTimeoutMillis: ESPERA_DE_CONEXION_MS };
    this.aplicacion = new pg.Pool({ connectionString: config.DATABASE_URL_APP, max: 10, ...espera });
    this.auth = new pg.Pool({ connectionString: config.DATABASE_URL_AUTH, max: 5, ...espera });
    this.sistema = new pg.Pool({ connectionString: config.DATABASE_URL_SISTEMA, max: 5, ...espera });
    this.db = drizzle(this.aplicacion);
    this.conEmpresa = crearConEmpresa(this.db, () => this.alConfirmarEventos);
  }

  async ping(): Promise<DatabaseStatus> {
    try {
      await this.aplicacion.query('select 1');
      return 'up';
    } catch {
      return 'down';
    }
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([this.aplicacion.end(), this.auth.end(), this.sistema.end()]);
  }
}
