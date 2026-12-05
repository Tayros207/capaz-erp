import { afterEach, describe, expect, it } from 'vitest';
import type { Config } from '../config/config.js';
import { DatabaseService, ESPERA_DE_CONEXION_MS } from './database.service.js';

// Sin base: crear el servicio no abre conexiones. Lo que se mira es la configuración de los tres grupos.

let servicio: DatabaseService | null = null;
afterEach(async () => {
  await servicio?.onModuleDestroy();
  servicio = null;
});

const URL = 'postgres://nadie:nada@127.0.0.1:1/ninguna';

describe('grupos de conexiones', () => {
  it('ninguno espera una conexión para siempre: con el grupo lleno, pedir otra falla en vez de colgar', () => {
    servicio = new DatabaseService({ DATABASE_URL_APP: URL, DATABASE_URL_AUTH: URL, DATABASE_URL_SISTEMA: URL } as Config);
    for (const grupo of [servicio.aplicacion, servicio.auth, servicio.sistema]) {
      expect(grupo.options.connectionTimeoutMillis).toBe(ESPERA_DE_CONEXION_MS);
    }
  });

  it('la espera deja despertar Neon tras su pausa (segundos) y no deja una petición colgada más de medio minuto', () => {
    expect(ESPERA_DE_CONEXION_MS).toBeGreaterThanOrEqual(10_000);
    expect(ESPERA_DE_CONEXION_MS).toBeLessThanOrEqual(30_000);
  });
});
