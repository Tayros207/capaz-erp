import type { AuthProvider, Tool } from '@modelcontextprotocol/client';
import { afterEach, describe, expect, it } from 'vitest';
import { resultadoParaModelo } from '../domain/contenido-externo.js';
import { conConexionMcp, type OpcionesDeConexion } from './cliente-mcp.js';
import { ErrorMcp } from './errores.js';
import { crearFetchSeguro } from './fetch-seguro.js';
import { refrescarCredenciales } from './oauth.js';
import { credencialesDePrueba, FilaDeCuentaSimulada, ServidorMcpSimulado, type OpcionesDelSimulado } from './pruebas.js';
import { ProveedorDeToken } from './tokens.js';

// El cliente MCP contra el servidor simulado en 127.0.0.1 (sin red externa).

let sim: ServidorMcpSimulado | null = null;
afterEach(async () => {
  await sim?.cerrar();
  sim = null;
});

async function iniciar(o: OpcionesDelSimulado = {}): Promise<{ s: ServidorMcpSimulado; opciones: (extra?: Partial<OpcionesDeConexion>) => OpcionesDeConexion }> {
  const s = await ServidorMcpSimulado.iniciar(o);
  sim = s;
  const { access_token } = s.emitirTokens();
  const fijo: AuthProvider = { token: async () => access_token };
  const opciones = (extra: Partial<OpcionesDeConexion> = {}): OpcionesDeConexion => ({
    servidor: { url: new URL(s.url), hostsPermitidos: [s.host], version: 'auto' },
    red: { permitirLocales: true },
    autenticacion: fijo,
    tiempoMs: 5_000,
    ...extra,
  });
  return { s, opciones };
}

async function error(p: Promise<unknown>): Promise<ErrorMcp> {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(ErrorMcp);
  return e as ErrorMcp;
}

const definicion = (s: ServidorMcpSimulado, nombre = 'buscar'): Tool => s.herramientas.find((h) => h.name === nombre) as Tool;
const sinGet = (s: ServidorMcpSimulado) => expect(s.peticiones.filter((p) => p.ruta === '/mcp' && p.metodo !== 'POST')).toEqual([]);

describe('conexión y operaciones', () => {
  it('era moderna (2026-07-28): lista y llama, con el token y sin canal SSE aparte', async () => {
    const { s, opciones } = await iniciar();
    const r = await conConexionMcp(opciones(), async (c) => {
      expect(c.era).toBe('moderna');
      const ops = await c.listarOperaciones();
      expect(ops.map((o) => o.name)).toEqual(['buscar', 'crear_pagina']);
      return c.llamar(definicion(s), { consulta: 'plotter' });
    });
    expect(r.esError).toBe(false);
    expect(resultadoParaModelo(r, { servidor: 'Simulado', operacion: 'buscar' }).texto).toContain('ok buscar {"consulta":"plotter"}');
    expect(s.peticiones.filter((p) => p.ruta === '/mcp').every((p) => p.autorizacion?.startsWith('Bearer acc-'))).toBe(true);
    expect(s.peticiones.some((p) => p.rpc === 'initialize')).toBe(false);
    sinGet(s);
  });

  it('era antigua (2025): cae a `initialize` sin declarar capacidades y sin abrir el GET de SSE', async () => {
    const { s, opciones } = await iniciar({ era: 'antigua' });
    await conConexionMcp(opciones(), async (c) => {
      expect(c.era).toBe('antigua');
      return c.llamar(definicion(s), { consulta: 'x' });
    });
    expect(s.peticiones.find((p) => p.rpc === 'initialize')?.params?.capabilities).toEqual({});
    sinGet(s);
  });

  it('acepta una respuesta en formato SSE', async () => {
    const { s, opciones } = await iniciar();
    s.comportamiento.buscar = 'sse';
    s.respuestas.buscar = 'por SSE';
    const r = await conConexionMcp(opciones(), (c) => c.llamar(definicion(s), { consulta: 'x' }));
    expect(r.contenido).toEqual([{ type: 'text', text: 'por SSE' }]);
  });

  it('un error de la herramienta llega como resultado, no como excepción', async () => {
    const { s, opciones } = await iniciar();
    s.comportamiento.buscar = 'error_de_herramienta';
    expect((await conConexionMcp(opciones(), (c) => c.llamar(definicion(s), { consulta: 'x' }))).esError).toBe(true);
  });
});

describe('defensas de la llamada', () => {
  it('valida los argumentos contra el esquema fijado ANTES de mandar nada', async () => {
    const { s, opciones } = await iniciar();
    const e = await error(conConexionMcp(opciones(), (c) => c.llamar(definicion(s), { consulta: '', otro: 1 })));
    expect(e.codigo).toBe('argumentos_invalidos');
    expect(s.peticiones.some((p) => p.rpc === 'tools/call')).toBe(false);
  });

  it('rechaza `input_required`: el servidor no puede pedir datos a mitad de la operación', async () => {
    const { s, opciones } = await iniciar();
    s.comportamiento.buscar = 'entrada_requerida';
    expect((await error(conConexionMcp(opciones(), (c) => c.llamar(definicion(s), { consulta: 'x' })))).codigo).toBe('entrada_requerida_no_soportada');
  });

  it('no sigue redirecciones', async () => {
    const { s, opciones } = await iniciar();
    s.comportamiento.buscar = 'redireccion';
    expect((await error(conConexionMcp(opciones(), (c) => c.llamar(definicion(s), { consulta: 'x' })))).codigo).toBe('redireccion_no_permitida');
    expect(s.peticiones.some((p) => p.ruta === '/otro')).toBe(false);
  });

  it('corta una respuesta demasiado grande', async () => {
    const { s, opciones } = await iniciar();
    s.comportamiento.buscar = 'enorme';
    expect((await error(conConexionMcp(opciones(), (c) => c.llamar(definicion(s), { consulta: 'x' })))).codigo).toBe('respuesta_muy_grande');
  });
});

describe('defensas de red y de tiempo', () => {
  // El tope corta ESPERAS (red, temporizadores), no un cálculo que ocupe la CPU; eso se acota donde se evalúa.
  it('el tiempo total corta la espera de un servidor lento', async () => {
    const { s, opciones } = await iniciar();
    s.comportamiento.buscar = 'lento';
    const inicio = Date.now();
    expect((await error(conConexionMcp(opciones({ tiempoMs: 300 }), (c) => c.llamar(definicion(s), { consulta: 'x' })))).codigo).toBe('tiempo_agotado');
    expect(Date.now() - inicio).toBeLessThan(2_000);
  });

  it('un host fuera de la lista no recibe ni una petición', async () => {
    const { s, opciones } = await iniciar();
    const o = opciones();
    const e = await error(conConexionMcp({ ...o, servidor: { ...o.servidor, hostsPermitidos: ['mcp.notion.com'] } }, (c) => c.listarOperaciones()));
    expect(e.codigo).toBe('destino_no_permitido');
    expect(s.peticiones).toEqual([]);
  });

  it('sin autorización válida pide reconectar', async () => {
    const { opciones } = await iniciar();
    expect((await error(conConexionMcp(opciones({ autenticacion: null }), (c) => c.listarOperaciones()))).codigo).toBe('cuenta_por_reconectar');
  });

  it('el fetch del transporte contesta GET y DELETE con 405 sin red y no habla con otra dirección', async () => {
    const { s } = await iniciar();
    const f = crearFetchSeguro({ permitirLocales: true, hostsPermitidos: [s.host] }, { tipo: 'transporte', servidor: new URL(s.url) });
    expect((await f(s.url, { method: 'GET' })).status).toBe(405);
    expect((await f(s.url, { method: 'DELETE' })).status).toBe(405);
    await expect(f(`${s.origen}/token`, { method: 'POST', body: '{}' })).rejects.toThrow();
    expect(s.peticiones).toEqual([]);
  });
});

describe('acceso vencido durante la llamada', () => {
  it('ante un 401 refresca (con candado y confirmación) y reintenta una vez', async () => {
    const { s, opciones } = await iniciar();
    const fila = new FilaDeCuentaSimulada();
    const t = s.emitirTokens();
    s.accesos.delete(t.access_token);
    fila.actual = { credenciales: credencialesDePrueba(s, t, null), version: 1 };
    const red = { permitirLocales: true, hostsPermitidos: [s.host] };
    const autenticacion = new ProveedorDeToken({ almacen: fila.almacen('c1'), servidorUrl: s.url, refrescar: (c) => refrescarCredenciales(c, red) });
    const r = await conConexionMcp(opciones({ autenticacion }), (c) => c.llamar(definicion(s), { consulta: 'x' }));
    expect(r.esError).toBe(false);
    expect(s.llamadasDeRefresco).toBe(1);
    expect(fila.actual?.version).toBe(2);
  });
});
