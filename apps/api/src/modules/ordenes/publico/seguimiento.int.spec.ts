import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { abrirSesion, activarModulo, agregarMiembro, crearEmpresa, darDeBajaModulo, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirPool, comoEmpresa } from '../../../pruebas/base-de-pruebas.js';
import { codigo, confirmarCritica, crearBorrador, crearCliente, datos, linea } from '../herramientas/pruebas-de-pedidos.js';

// Enlace de seguimiento por HTTP real: crear → abrir sin sesión → desactivar, y todo lo que NO debe pasar.

let app: AppDePruebas;
let appPool: pg.Pool;
let dueno: Sesion;
let otra: Sesion;
let lector: Sesion;
let empresaId: string;
let clienteId: string;

const NO_DISPONIBLE = 'Este enlace ya no está disponible';

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  dueno = await abrirSesion(app, 'Dueña del seguimiento');
  empresaId = await crearEmpresa(dueno, 'Gráfica del seguimiento');
  await activarModulo(empresaId, 'ordenes');
  // Cambiar de cliente se hace con «Corregir venta», que necesita saber de Finanzas que no hay pagos.
  await activarModulo(empresaId, 'registro');
  datos(await dueno.herramienta('registro_iniciar', {}));
  clienteId = await crearCliente(dueno, 'Cristina Secreta');
  lector = await agregarMiembro(app, empresaId, await abrirSesion(app, 'Lector del seguimiento'), { modulo: 'ordenes', nivel: 'lectura', alcance: 'todos' });
  otra = await abrirSesion(app, 'Otra empresa del seguimiento');
  await activarModulo(await crearEmpresa(otra, 'Imprenta ajena'), 'ordenes');
});
afterAll(async () => {
  await app.cerrar();
  await appPool.end();
});

const borrador = async () => crearBorrador(dueno, clienteId, { lineas: [linea('Volantes <b>A5</b>', 987.65, 2)], notas: 'NOTA INTERNA', entregaEl: '2027-03-15' });
async function confirmado(): Promise<{ id: string; codigo: string }> {
  const p = await borrador();
  return datos(await dueno.herramienta('pedido_confirmar', { id: p.id }));
}
async function enlazar(id: string): Promise<{ token: string; enlaceId: string }> {
  const r = datos(await confirmarCritica(dueno, 'pedido_enlace_generar', { id }));
  return { token: r.url.split('/').at(-1), enlaceId: r.enlace.id };
}
const ver = async (token: string) => {
  const r = await fetch(`${app.url}/api/v1/p/${token}`, { redirect: 'manual' });
  return { estado: r.status, cabeceras: r.headers, html: await r.text() };
};
const enlaces = async (pedidoId: string) => datos(await dueno.herramienta('pedido_enlaces_listar', { pedidoId })).items;

describe('crear y ver', () => {
  it('guarda solo el sha256 y la página muestra el avance sin precios, notas ni cliente', async () => {
    const p = await confirmado();
    const e = await enlazar(p.id);
    expect(e.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const [fila] = await comoEmpresa(appPool, empresaId, async (c) => (await c.query('select token_hash from ordenes.enlaces where id = $1', [e.enlaceId])).rows);
    expect(fila.token_hash).toBe(createHash('sha256').update(e.token).digest('hex'));

    const r = await ver(e.token);
    expect(r.estado).toBe(200);
    expect(r.cabeceras.get('cache-control')).toBe('no-store');
    expect(r.cabeceras.get('content-security-policy')).toContain("default-src 'none'");
    expect(r.cabeceras.get('x-robots-tag')).toContain('noindex');
    expect(r.html).toContain(`Pedido ${p.codigo}`);
    // Sin razón social cargada, el nombre de la organización.
    expect(r.html).toContain('Gráfica del seguimiento');
    expect(r.html).toContain('Recibimos tu pedido.');
    expect(r.html).toContain('15/03/2027');
    expect(r.html).toContain('Volantes &lt;b&gt;A5&lt;/b&gt;');
    for (const secreto of ['987', '1,975', 'S/', 'NOTA INTERNA', 'Cristina', '<script']) expect(r.html, secreto).not.toContain(secreto);
    expect((await enlaces(p.id))[0]).toMatchObject({ estado: 'vigente', vistas: 1 });
  });

  it('sigue el estado del pedido y dos visitas seguidas cuentan una', async () => {
    const p = await confirmado();
    const e = await enlazar(p.id);
    await ver(e.token);
    datos(await dueno.herramienta('pedido_cambiar_estado', { id: p.id, estado: 'listo' }));
    expect((await ver(e.token)).html).toContain('Tu pedido está listo.');
    expect((await enlaces(p.id))[0].vistas).toBe(1);
  });

  it('un borrador no se comparte', async () => {
    const p = await borrador();
    expect(codigo(await dueno.herramienta('pedido_enlace_generar', { id: p.id }))).toBe('conflicto');
  });
});

describe('lo que no debe pasar', () => {
  it('un token inventado y uno desactivado reciben la misma página 404', async () => {
    const p = await confirmado();
    const e = await enlazar(p.id);
    expect(datos(await dueno.herramienta('pedido_enlace_revocar', { id: e.enlaceId })).estado).toBe('revocado');
    const [revocado, inventado, corto] = [await ver(e.token), await ver('A'.repeat(43)), await ver('abc')];
    for (const r of [revocado, inventado, corto]) {
      expect(r.estado).toBe(404);
      expect(r.html).toContain(NO_DISPONIBLE);
    }
    expect(revocado.html).toBe(inventado.html);
  });

  it('un enlace vencido deja de funcionar', async () => {
    const p = await confirmado();
    const e = await enlazar(p.id);
    await comoEmpresa(appPool, empresaId, async (c) => c.query(`update ordenes.enlaces set vence_en = now() - interval '1 second' where id = $1`, [e.enlaceId]), { confirmar: true });
    expect((await ver(e.token)).estado).toBe(404);
  });

  it('quien solo lee no crea ni desactiva, y otra empresa no ve nada', async () => {
    const p = await confirmado();
    const e = await enlazar(p.id);
    expect(codigo(await lector.herramienta('pedido_enlace_generar', { id: p.id }))).toBe('modulo_solo_lectura');
    expect(codigo(await lector.herramienta('pedido_enlace_revocar', { id: e.enlaceId }))).toBe('modulo_solo_lectura');
    expect(codigo(await otra.herramienta('pedido_enlaces_listar', { pedidoId: p.id }))).toBe('no_encontrado');
    expect(codigo(await otra.herramienta('pedido_enlace_revocar', { id: e.enlaceId }))).toBe('no_encontrado');
    expect(codigo(await otra.herramienta('pedido_enlace_generar', { id: p.id }))).toBe('no_encontrado');
    expect((await ver(e.token)).estado).toBe(200);
  });
});

describe('lo que corta el enlace', () => {
  it('cambiar el pedido de cliente lo desactiva', async () => {
    const p = await confirmado();
    const e = await enlazar(p.id);
    const otroCliente = await crearCliente(dueno, 'Otro comprador');
    datos(await confirmarCritica(dueno, 'venta_corregir', { id: p.id, motivoCodigo: 'error_digitacion', clienteId: otroCliente, versionEsperada: 1 }));
    expect((await ver(e.token)).estado).toBe(404);
    expect((await enlaces(p.id))[0].estado).toBe('revocado');
  });

  it('aun con el origen frenado por llaves malas, un enlace bueno sigue abriendo', async () => {
    const e = await enlazar((await confirmado()).id);
    for (let i = 0; i < 31; i++) await ver('B'.repeat(43));
    expect((await ver('B'.repeat(43))).estado).toBe(429);
    expect((await ver(e.token)).estado).toBe(200);
  });

  it('con Pedidos dado de baja responde como un enlace que no sirve', async () => {
    const e = await enlazar((await confirmado()).id);
    await darDeBajaModulo(empresaId, 'ordenes');
    try {
      const r = await ver(e.token);
      expect(r.estado).not.toBe(500);
      expect(r.estado).not.toBe(200);
    } finally {
      await activarModulo(empresaId, 'ordenes');
    }
  });
});
