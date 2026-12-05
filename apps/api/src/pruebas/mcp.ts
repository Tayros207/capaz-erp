import { randomBytes } from 'node:crypto';
import { activarModulo, abrirSesion, agregarMiembro, crearEmpresa, type RespuestaHttp, type Sesion } from '../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from './app-de-pruebas.js';
import { abrirPool } from './base-de-pruebas.js';
import { ServidorMcpSimulado, type OpcionesDelSimulado } from '../modules/mcp/cliente/pruebas.js';

// Utilidades de las pruebas de integración del módulo MCP (`src/pruebas/` queda fuera del build): la aplicación real
// con el módulo encendido y destinos locales, y el servidor MCP simulado. Nada sale a internet.

const VARIABLES = ['MCP_CLIENTE', 'PERMITIR_DESTINOS_LOCALES', 'CONEXIONES_CLAVE', 'CONEXIONES_CLAVE_VERSION', 'MCP_TIEMPO_MS'] as const;

export type Entorno = {
  app: AppDePruebas;
  sim: ServidorMcpSimulado;
  owner: ReturnType<typeof abrirPool>;
  cerrar: () => Promise<void>;
};

export async function levantarMcp(opciones: OpcionesDelSimulado = {}): Promise<Entorno> {
  const antes = new Map(VARIABLES.map((v) => [v, process.env[v]]));
  Object.assign(process.env, { MCP_CLIENTE: 'activa', PERMITIR_DESTINOS_LOCALES: 'true', CONEXIONES_CLAVE: randomBytes(32).toString('base64'), CONEXIONES_CLAVE_VERSION: '1', MCP_TIEMPO_MS: '5000' });
  const app = await levantarApp();
  const sim = await ServidorMcpSimulado.iniciar(opciones);
  const owner = abrirPool('owner');
  return {
    app,
    sim,
    owner,
    async cerrar() {
      await app.cerrar();
      await sim.cerrar();
      await owner.end();
      for (const [v, valor] of antes) {
        if (valor === undefined) delete process.env[v];
        else process.env[v] = valor;
      }
    },
  };
}

export type Empresa = { dueno: Sesion; empresaId: string };

export async function crearTaller(app: AppDePruebas, nombre = 'Taller MCP'): Promise<Empresa> {
  const dueno = await abrirSesion(app, 'Dueña MCP');
  const empresaId = await crearEmpresa(dueno, nombre);
  await activarModulo(empresaId, 'mcp');
  return { dueno, empresaId };
}

export async function nuevoMiembro(app: AppDePruebas, empresaId: string, nivel: 'completo' | 'lectura' = 'completo'): Promise<Sesion> {
  return agregarMiembro(app, empresaId, await abrirSesion(app, 'Empleado MCP'), { modulo: 'mcp', nivel, alcance: 'todos' });
}

export function datos(r: RespuestaHttp): any {
  if (!r.cuerpo?.ok) throw new Error(`Se esperaba éxito: ${JSON.stringify(r.cuerpo)}`);
  return r.cuerpo.datos;
}

export const codigo = (r: RespuestaHttp): string => r.cuerpo?.error?.codigo ?? (r.cuerpo?.requiereConfirmacion ? 'requiere_confirmacion' : 'ok');

/** Pide la confirmación (debe pedirla) y la devuelve sin confirmar. */
export async function pedirConfirmacion(s: Sesion, nombre: string, args: unknown): Promise<{ resumen: string; token: string }> {
  const r = await s.herramienta(nombre, args);
  if (!r.cuerpo?.requiereConfirmacion) throw new Error(`Se esperaba pedir confirmación: ${JSON.stringify(r.cuerpo)}`);
  return r.cuerpo.requiereConfirmacion;
}

export async function confirmar(s: Sesion, nombre: string, args: unknown): Promise<RespuestaHttp> {
  const { token } = await pedirConfirmacion(s, nombre, args);
  return s.herramienta(nombre, args, { confirmacion: token });
}

export async function agregarServidor(dueno: Sesion, sim: ServidorMcpSimulado, nombre = 'Simulado'): Promise<string> {
  return datos(await confirmar(dueno, 'mcp_servidor_agregar', { nombre, url: sim.url })).id as string;
}

/** Conecta la cuenta de `s`: pide la dirección, «pulsa Permitir» en el simulado y completa. */
export async function conectar(s: Sesion, sim: ServidorMcpSimulado, servidorId: string): Promise<{ cuentaId: string; retorno: { code: string; state: string; iss?: string } }> {
  const inicio = datos(await s.herramienta('mcp_cuenta_conectar', { servidorId, consentimiento: true }));
  const retorno = sim.autorizar(inicio.urlDeAutorizacion);
  return { cuentaId: datos(await s.herramienta('mcp_cuenta_completar', { retorno })).id as string, retorno };
}

export async function listarOperaciones(s: Sesion, servidorId: string, refrescar = false) {
  return datos(await s.herramienta('mcp_operaciones_listar', { servidorId, refrescar })).items as any[];
}

export async function revisar(dueno: Sesion, servidorId: string, nombre: string, clasificacion: 'lectura' | 'escritura'): Promise<void> {
  const op = (await listarOperaciones(dueno, servidorId)).find((o) => o.nombre === nombre);
  datos(await dueno.herramienta('mcp_operacion_revisar', { servidorId, nombre, hashEsquema: op.hashEsquema, clasificacion, estado: 'activa' }));
}

/** Empresa con el servidor simulado agregado, la dueña conectada, `buscar` revisada como lectura y `crear_pagina` como escritura. */
export async function tallerListo(e: Entorno): Promise<Empresa & { servidorId: string; cuentaId: string }> {
  const taller = await crearTaller(e.app);
  const servidorId = await agregarServidor(taller.dueno, e.sim);
  const { cuentaId } = await conectar(taller.dueno, e.sim, servidorId);
  await listarOperaciones(taller.dueno, servidorId, true);
  await revisar(taller.dueno, servidorId, 'buscar', 'lectura');
  await revisar(taller.dueno, servidorId, 'crear_pagina', 'escritura');
  return { ...taller, servidorId, cuentaId };
}

/** Filas leídas o cambiadas como el dueño de la base, que también está bajo la RLS (empresa y persona fijadas). */
export async function comoPersona<T extends Record<string, unknown>>(e: Entorno, empresaId: string, usuarioId: string, consulta: string, valores: unknown[] = []): Promise<T[]> {
  const c = await e.owner.connect();
  try {
    await c.query('begin');
    await c.query(`select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)`, [empresaId, usuarioId]);
    const r = await c.query(consulta, valores);
    await c.query('commit');
    return r.rows as T[];
  } catch (error) {
    await c.query('rollback').catch(() => undefined);
    throw error;
  } finally {
    c.release();
  }
}

/** Cuántas veces llegó un `tools/call` de esa herramienta al servidor simulado. */
export const llamadasA = (sim: ServidorMcpSimulado, herramienta: string): number => sim.peticiones.filter((p) => p.rpc === 'tools/call' && p.params?.name === herramienta).length;
