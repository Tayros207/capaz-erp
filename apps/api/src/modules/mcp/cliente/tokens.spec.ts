import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ErrorMcp } from './errores.js';
import { refrescarCredenciales } from './oauth.js';
import { credencialesDePrueba, FilaDeCuentaSimulada, ServidorMcpSimulado } from './pruebas.js';
import { ProveedorDeToken } from './tokens.js';

// Refresco con rotación contra el servidor simulado (que, como Notion, revoca todo si se reusa un token rotado).
// Sin red externa: todo en 127.0.0.1.

let sim: ServidorMcpSimulado;
let fila: FilaDeCuentaSimulada;
const AHORA = 1_000_000;

beforeEach(async () => {
  sim = await ServidorMcpSimulado.iniciar();
  fila = new FilaDeCuentaSimulada();
});
afterEach(() => sim.cerrar());

const red = () => ({ permitirLocales: true, hostsPermitidos: [sim.host] });
const proveedor = (clave = 'proceso-1') => new ProveedorDeToken({ almacen: fila.almacen(clave), servidorUrl: sim.url, refrescar: (c) => refrescarCredenciales(c, red(), { ahora: AHORA }), ahora: () => AHORA });

/** Cuenta conectada cuyo acceso vence en `venceEnMs`. */
function conectada(venceEnMs: number | null) {
  const t = sim.emitirTokens();
  fila.actual = { credenciales: credencialesDePrueba(sim, t, venceEnMs === null ? null : AHORA + venceEnMs), version: 1 };
  return t;
}

async function error(p: Promise<unknown>): Promise<ErrorMcp> {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ErrorMcp);
  return e as ErrorMcp;
}

describe('token de acceso', () => {
  it('si no está por vencer, lo da sin ir a la red', async () => {
    const t = conectada(60 * 60_000);
    expect(await proveedor().token()).toBe(t.access_token);
    expect(sim.llamadasDeRefresco).toBe(0);
  });

  it('si está por vencer, refresca, CONFIRMA lo nuevo y recién entonces lo usa', async () => {
    const viejo = conectada(30_000);
    const nuevo = await proveedor().token();
    expect(nuevo).not.toBe(viejo.access_token);
    expect(fila.actual?.version).toBe(2);
    expect(fila.actual?.credenciales.accessToken).toBe(nuevo);
    expect(fila.eventos).toEqual([`confirmado:${nuevo}`]);
    expect(sim.refrescos.get(viejo.refresh_token)).toBe('rotado');
    expect(fila.actual?.credenciales.refreshToken).not.toBe(viejo.refresh_token);
  });

  it('si la confirmación falla, el acceso nuevo NO se usa', async () => {
    conectada(30_000);
    fila.falloAlConfirmar = true;
    await error(proveedor().token());
    expect(fila.actual?.version).toBe(1);
  });

  it('sin cuenta conectada, lo dice', async () => {
    expect((await error(proveedor().token())).codigo).toBe('cuenta_sin_conectar');
  });
});

describe('dos refrescos a la vez hacen uno', () => {
  it('en el mismo proceso: comparten el refresco en curso', async () => {
    conectada(30_000);
    const p = proveedor('mismo');
    const q = proveedor('mismo');
    const tokens = await Promise.all([p.token(), q.token(), p.token()]);
    expect(new Set(tokens).size).toBe(1);
    expect(sim.llamadasDeRefresco).toBe(1);
  });

  // Dos almacenes con claves distintas sobre la MISMA fila simulada: el candado es una cola en memoria que imita el
  // `for update` de la base. Que la base real serialice de verdad lo prueba el bloque B (integración).
  it('con dos almacenes sobre la misma fila (candado simulado): el segundo usa lo del primero sin reusar el token rotado', async () => {
    conectada(30_000);
    const [a, b] = await Promise.all([proveedor('proceso-A').token(), proveedor('proceso-B').token()]);
    expect(a).toBe(b);
    expect(sim.llamadasDeRefresco).toBe(1);
    expect(sim.revocado).toBe(false);
    expect(fila.actual?.version).toBe(2);
  });

  it('ante un 401, si otro proceso ya refrescó, usa lo suyo sin ir a la red', async () => {
    conectada(60 * 60_000);
    const p = proveedor('proceso-A');
    await p.token();
    // Otro proceso, con el mismo acceso, recibe un 401 y refresca.
    const otro = proveedor('proceso-B');
    await otro.token();
    await otro.onUnauthorized();
    expect(sim.llamadasDeRefresco).toBe(1);
    await p.onUnauthorized();
    expect(sim.llamadasDeRefresco).toBe(1);
    expect(sim.revocado).toBe(false);
    expect(await p.token()).toBe(fila.actual?.credenciales.accessToken);
  });
});

describe('rechazo definitivo', () => {
  it('con el refresco revocado, la cuenta queda para reconectar', async () => {
    conectada(30_000);
    sim.revocado = true;
    const e = await error(proveedor().token());
    expect(e.codigo).toBe('cuenta_por_reconectar');
    expect(fila.marcadaParaReconectar).toBe('invalid_grant');
    expect(fila.actual?.version).toBe(1);
  });

  it('sin token de refresco, pide reconectar sin ir a la red', async () => {
    const t = sim.emitirTokens();
    fila.actual = { credenciales: credencialesDePrueba(sim, { ...t, refresh_token: null }, AHORA + 1_000), version: 1 };
    expect((await error(proveedor().token())).codigo).toBe('cuenta_por_reconectar');
    expect(sim.llamadasDeRefresco).toBe(0);
  });

  it('el refresco va solo a los hosts permitidos', async () => {
    conectada(30_000);
    const p = new ProveedorDeToken({ almacen: fila.almacen('x'), servidorUrl: sim.url, refrescar: (c) => refrescarCredenciales(c, { permitirLocales: true, hostsPermitidos: ['otro.ejemplo'] }, { ahora: AHORA }), ahora: () => AHORA });
    expect((await error(p.token())).codigo).toBe('destino_no_permitido');
    expect(sim.llamadasDeRefresco).toBe(0);
  });
});
