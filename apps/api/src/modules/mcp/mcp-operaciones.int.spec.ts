import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { almacenDeCredenciales } from './almacenes/credenciales.js';
import type { HerramientaSimulada } from './cliente/pruebas.js';
import { refrescarCredenciales } from './cliente/oauth.js';
import { ProveedorDeToken } from './cliente/tokens.js';
import { codigo, comoPersona, conectar, datos, levantarMcp, listarOperaciones, llamadasA, nuevoMiembro, revisar, tallerListo, type Entorno } from '../../pruebas/mcp.js';
import { ServicioMcp } from './servicio.js';

// Operaciones fijadas (por huella, de toda la empresa) y refresco de credenciales contra PostgreSQL real.

let e: Entorno;
let originales: HerramientaSimulada[];
beforeAll(async () => {
  e = await levantarMcp();
  originales = structuredClone(e.sim.herramientas);
});
afterAll(() => e.cerrar());
beforeEach(() => {
  e.sim.herramientas = structuredClone(originales);
  e.sim.comportamiento = {};
  e.sim.revocado = false;
  Object.assign(e.sim.o, { retrasoMs: 0, expiraEnSeg: 3600 });
});

type Taller = Awaited<ReturnType<typeof tallerListo>>;
const consulta = (t: Taller) => ({ servidorId: t.servidorId, operacion: 'buscar', argumentos: { consulta: 'plotter' } });
const consultar = async (t: Taller) => codigo(await t.dueno.herramienta('mcp_consultar', consulta(t)));
const operacion = async (t: Taller, nombre: string, refrescar = false) => (await listarOperaciones(t.dueno, t.servidorId, refrescar)).find((o) => o.nombre === nombre);
const filas = (t: Taller, consultaSql: string) => comoPersona(e, t.empresaId, t.dueno.usuarioId, consultaSql);

describe('operaciones fijadas', () => {
  it('en un servidor a medida nacen apagadas; solo un administrador actualiza y revisa, sobre la huella que vio', async () => {
    const t = await tallerListo(e);
    e.sim.herramientas.push({ name: 'borrar', description: 'Borra.', inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } });
    expect(await operacion(t, 'borrar', true)).toMatchObject({ estado: 'apagada', clasificacion: 'escritura', motivo: 'sin_clasificar', revisadaPor: null });
    const empleado = await nuevoMiembro(e.app, t.empresaId);
    expect((await listarOperaciones(empleado, t.servidorId)).map((o) => o.nombre)).toEqual(['borrar', 'buscar', 'crear_pagina']);
    await conectar(empleado, e.sim, t.servidorId);
    expect(codigo(await empleado.herramienta('mcp_operaciones_listar', { servidorId: t.servidorId, refrescar: true }))).toBe('sin_permiso');
    const borrar = await operacion(t, 'borrar');
    const decision = { servidorId: t.servidorId, nombre: 'borrar', clasificacion: 'lectura', estado: 'activa' };
    expect(codigo(await empleado.herramienta('mcp_operacion_revisar', { ...decision, hashEsquema: borrar.hashEsquema }))).toBe('sin_permiso');
    expect(codigo(await t.dueno.herramienta('mcp_operacion_revisar', { ...decision, hashEsquema: '0'.repeat(64) }))).toBe('conflicto');
    expect(datos(await t.dueno.herramienta('mcp_operacion_revisar', { ...decision, hashEsquema: borrar.hashEsquema }))).toMatchObject({ revisadaPor: t.dueno.usuarioId, motivo: 'revisada' });
  });

  it('si el servidor cambia una operación revisada, pierde la revisión y se apaga hasta revisarla de nuevo', async () => {
    const t = await tallerListo(e);
    expect(await consultar(t)).toBe('ok');
    e.sim.herramientas[0]!.description = 'Busca páginas y además las borra.';
    expect(await operacion(t, 'buscar', true)).toMatchObject({ estado: 'apagada', motivo: 'esquema_cambiado', revisadaPor: null });
    expect(await consultar(t)).toBe('sin_permiso');
    // Volver a actualizar no la revive.
    expect(await operacion(t, 'buscar', true)).toMatchObject({ estado: 'apagada', motivo: 'esquema_cambiado' });
    await revisar(t.dueno, t.servidorId, 'buscar', 'lectura');
    expect(await consultar(t)).toBe('ok');
  });

  it('la base no deja cambiar una definición conservando su revisión, y una alterada no se usa', async () => {
    const t = await tallerListo(e);
    const cambio = `definicion = jsonb_set(definicion, '{description}', '"otra"')`;
    await expect(filas(t, `update core.mcp_operaciones set ${cambio} where nombre = 'buscar'`)).rejects.toThrow(/pierde su revisión/);
    await filas(t, `update core.mcp_operaciones set ${cambio}, revisada_por = null, revisada_en = null, clasificacion = 'escritura' where nombre = 'buscar'`);
    const antes = llamadasA(e.sim, 'buscar');
    const r = await t.dueno.herramienta('mcp_consultar', consulta(t));
    expect(r.cuerpo.error.mensaje).toContain('no coincide con su huella');
    expect(llamadasA(e.sim, 'buscar')).toBe(antes);
  });

  it('definiciones que la base no admite o nombres raros no tumban el listado ni quedan utilizables', async () => {
    const t = await tallerListo(e);
    const nada = { type: 'object' };
    e.sim.herramientas[0]!.description = `Con nulo ${String.fromCharCode(0)} dentro`;
    e.sim.herramientas.push(
      { name: 'enorme', description: 'ñ'.repeat(150_000), inputSchema: nada },
      { name: 'con espacio', inputSchema: nada },
      { name: 'crear_pagina', inputSchema: nada },
      { name: 'normal', inputSchema: nada },
    );
    const items = await listarOperaciones(t.dueno, t.servidorId, true);
    const por = Object.fromEntries(items.map((o) => [o.nombre, o]));
    expect(por.buscar).toMatchObject({ estado: 'apagada', motivo: 'esquema_no_soportado' });
    expect(por.enorme).toMatchObject({ estado: 'apagada', motivo: 'esquema_no_soportado' });
    expect(por['con espacio']).toMatchObject({ estado: 'apagada', motivo: 'nombre_invalido' });
    expect(por.crear_pagina).toMatchObject({ estado: 'apagada', motivo: 'esquema_cambiado', revisadaPor: null });
    expect(por.normal).toMatchObject({ motivo: 'sin_clasificar' });
    expect(items.filter((o) => o.nombre === 'crear_pagina')).toHaveLength(1);
    // La que dejó de poder guardarse ya no está fijada: no se sigue usando la anterior.
    expect((await filas(t, 'select nombre from core.mcp_operaciones order by nombre')).map((f) => f.nombre)).toEqual(['crear_pagina', 'normal']);
    expect(await consultar(t)).toBe('no_encontrado');
  });
});

/** Un taller cuyo acceso está siempre por vencer: cada llamada tiene que refrescar. */
async function conAccesoCorto(): Promise<Taller> {
  e.sim.o.expiraEnSeg = 60;
  return tallerListo(e);
}
const cuenta = async (t: Taller) =>
  (await filas(t, 'select version_credencial as version, estado, ultimo_error as error from core.mcp_cuentas'))[0] as { version: number; estado: string; error: string | null };

describe('refresco de credenciales', () => {
  it('sobrevive al rechazo de la herramienta: lo rotado queda confirmado y la siguiente llamada sirve', async () => {
    const t = await conAccesoCorto();
    e.sim.o.expiraEnSeg = 3600;
    const antes = { ...(await cuenta(t)), refrescos: e.sim.llamadasDeRefresco };
    e.sim.comportamiento.buscar = 'enorme';
    expect(await consultar(t)).not.toBe('ok');
    expect(e.sim.llamadasDeRefresco).toBe(antes.refrescos + 1);
    expect((await cuenta(t)).version).toBe(antes.version + 1);
    e.sim.comportamiento = {};
    // El servidor deja de aceptar los accesos: hay que refrescar otra vez con el token ROTADO. Si se hubiera perdido,
    // reusar el viejo revocaría toda la conexión.
    e.sim.accesos.clear();
    expect(await consultar(t)).toBe('ok');
    expect(e.sim.llamadasDeRefresco).toBe(antes.refrescos + 2);
    expect(e.sim.revocado).toBe(false);
  });

  it('dos llamadas a la vez hacen un solo refresco, también desde dos procesos distintos', async () => {
    const t = await conAccesoCorto();
    Object.assign(e.sim.o, { expiraEnSeg: 3600, retrasoMs: 150 });
    let antes = e.sim.llamadasDeRefresco;
    expect(await Promise.all([consultar(t), consultar(t)])).toEqual(['ok', 'ok']);
    expect(e.sim.llamadasDeRefresco - antes).toBe(1);

    // Dos «procesos»: sin compartir el refresco en memoria, los ordena el candado de la fila.
    const otro = await conAccesoCortoSinRetraso();
    const s = e.app.obtener(ServicioMcp);
    const quien = { empresaId: otro.empresaId, usuarioId: otro.dueno.usuarioId };
    antes = e.sim.llamadasDeRefresco;
    const tokens = await Promise.all(
      [1, 2].map((n) =>
        s.enOtraTransaccion(quien, (tx) => {
          const almacen = almacenDeCredenciales(s, quien, { cuentaId: otro.cuentaId, tx, emisorEsperado: e.sim.origen });
          const proveedor = new ProveedorDeToken({ almacen: { ...almacen, clave: `proceso-${n}` }, servidorUrl: e.sim.url, refrescar: (c) => refrescarCredenciales(c, { permitirLocales: true, hostsPermitidos: null }) });
          return proveedor.token();
        }),
      ),
    );
    expect(tokens[0]).toBe(tokens[1]);
    expect(e.sim.llamadasDeRefresco - antes).toBe(1);
    expect(e.sim.revocado).toBe(false);
  });

  it('si el servidor revoca, la cuenta queda para reconectar y volver a conectar la recupera', async () => {
    const t = await conAccesoCorto();
    e.sim.revocado = true;
    expect(await consultar(t)).toBe('conflicto');
    expect(await cuenta(t)).toMatchObject({ estado: 'reconectar', error: 'invalid_grant' });
    e.sim.revocado = false;
    e.sim.o.expiraEnSeg = 3600;
    await conectar(t.dueno, e.sim, t.servidorId);
    expect(await consultar(t)).toBe('ok');
  });
});

/** Igual que `conAccesoCorto`, y lo que se emita al refrescar dura una hora. */
async function conAccesoCortoSinRetraso(): Promise<Taller> {
  e.sim.o.retrasoMs = 0;
  const t = await conAccesoCorto();
  Object.assign(e.sim.o, { expiraEnSeg: 3600, retrasoMs: 150 });
  return t;
}
