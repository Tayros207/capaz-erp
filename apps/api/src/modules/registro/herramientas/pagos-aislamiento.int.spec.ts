import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirPool, comoEmpresa } from '../../../pruebas/base-de-pruebas.js';
import { asegurarClaveDeCifrado } from '../../../pruebas/clave-de-cifrado.js';
import { aprobar, crearEquipo, cuentaVerificada, deudaPorPagar, eventosDePagos, NUMERO_DE_CUENTA, programar, proveedorDe, type Equipo } from './pruebas-de-pagos.js';
import { codigoDe, confirmando, datosDe } from './pruebas-de-registro.js';

// Con dos empresas, cada una ve y toca solo lo suyo: pagos, cuentas, hechos y configuración, aunque se cambie el identificador.

let app: AppDePruebas;
let appPool: pg.Pool;
let A: Equipo;
let B: Equipo;
let proveedorA: string;
let otroDeB: string;
let cuentaA: string;
let pagoA: any;

beforeAll(async () => {
  asegurarClaveDeCifrado();
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  [A, B] = await Promise.all([crearEquipo(app, 'Aislamiento A'), crearEquipo(app, 'Aislamiento B')]);
  proveedorA = await proveedorDe(A.dueno, 'Papelera Lima');
  cuentaA = await cuentaVerificada(A.dueno, A.beto, proveedorA);
  pagoA = (await programar(A.dueno, { deudaId: (await deudaPorPagar(A.dueno, proveedorA, 20_000)).id, cuentaDestinoId: cuentaA })).pago;
  otroDeB = await proveedorDe(B.dueno, 'Otro de B');
  // B también tiene lo suyo, para que las listas no estén vacías por casualidad.
  const proveedorB = await proveedorDe(B.dueno, 'Proveedor de B');
  const cuentaB = await cuentaVerificada(B.dueno, B.beto, proveedorB, { numero: '55544433322211' });
  await programar(B.dueno, { deudaId: (await deudaPorPagar(B.dueno, proveedorB, 30_000)).id, cuentaDestinoId: cuentaB });
});
afterAll(async () => {
  await app.cerrar();
  await appPool.end();
});

describe('la otra empresa no ve nada de la mía', () => {
  it('las listas de B no traen los pagos ni las cuentas de A, y las de A tampoco los de B', async () => {
    const pagosB = (await datosDe(B.dueno, 'pagos_listar', {})).items;
    expect(pagosB).toHaveLength(1);
    expect(pagosB.map((p: any) => p.id)).not.toContain(pagoA.id);
    expect(pagosB.every((p: any) => p.proveedorNombre === 'Proveedor de B')).toBe(true);
    const cuentasB = (await datosDe(B.lector, 'cuentas_proveedor_listar', { incluirInactivas: true })).items;
    expect(cuentasB.map((c: any) => c.id)).not.toContain(cuentaA);
    expect((await datosDe(A.dueno, 'pagos_listar', {})).items.map((p: any) => p.id)).toEqual([pagoA.id]);
    expect((await datosDe(B.dueno, 'cuentas_proveedor_listar', { proveedorId: proveedorA })).items).toEqual([]);
  });

  it('con el identificador de A, B recibe «no existe» y no ve ni un dato', async () => {
    for (const [nombre, args] of [
      ['pago_ver', { id: pagoA.id }],
      ['cuenta_proveedor_ver_numero', { id: cuentaA }],
      ['pago_editar', { id: pagoA.id, concepto: 'robado' }],
      ['pago_anular', { id: pagoA.id, motivo: 'robado' }],
      ['cuenta_proveedor_desactivar', { id: cuentaA, motivo: 'robado' }],
    ] as const) {
      const r = await B.dueno.herramienta(nombre, args);
      expect(codigoDe(r), nombre).toBe('no_encontrado');
      expect(JSON.stringify(r.cuerpo), nombre).not.toContain('Papelera');
    }
  });

  it('B no aprueba, rechaza ni verifica lo de A: queda como estaba y no deja hechos en A', async () => {
    const antes = (await eventosDePagos(appPool, A.empresa)).length;
    expect(codigoDe((await confirmando(B.beto, 'pagos_aprobar', { ids: [pagoA.id] })).respuesta)).toBe('no_encontrado');
    // Mezclado con uno propio, el ajeno se informa como inexistente y el propio sigue su camino.
    const propio = (await programar(B.dueno, { deudaId: (await deudaPorPagar(B.dueno, otroDeB, 4_000)).id })).pago;
    const mezcla = await datosDe(B.beto, 'pagos_rechazar', { ids: [pagoA.id, propio.id], motivo: 'prueba' });
    expect(mezcla.pagos.map((p: any) => p.id)).toEqual([propio.id]);
    expect(mezcla.omitidos).toEqual([{ id: pagoA.id, codigo: null, mensaje: 'No existe ese pago.' }]);
    const nuevaA = (await confirmando(A.dueno, 'cuenta_proveedor_guardar', { proveedorId: proveedorA, banco: 'bbva', tipoNumero: 'cuenta', numero: '98798798798798', titular: 'Papelera' })).respuesta.cuerpo.datos;
    expect(codigoDe((await confirmando(B.beto, 'cuenta_proveedor_verificar', { id: nuevaA.id })).respuesta)).toBe('no_encontrado');
    expect((await datosDe(A.dueno, 'pago_ver', { id: pagoA.id })).pago).toMatchObject({ estado: 'pendiente', aprobadores: [] });
    expect((await eventosDePagos(appPool, A.empresa)).length).toBe(antes + 1); // solo la cuenta nueva de A
  });

  it('B no programa un pago sobre la deuda de A ni usa su cuenta o su proveedor', async () => {
    const deudaA = await deudaPorPagar(A.dueno, proveedorA, 12_000);
    expect(codigoDe(await B.dueno.herramienta('pago_programar', { deudaId: deudaA.id }))).toBe('no_encontrado');
    expect(codigoDe(await B.dueno.herramienta('pago_programar', { proveedorId: proveedorA, concepto: 'x', montoCentimos: 5_000 }))).toBe('no_encontrado');
    const deudaB = await deudaPorPagar(B.dueno, otroDeB, 9_000);
    expect(codigoDe(await B.dueno.herramienta('pago_programar', { deudaId: deudaB.id, cuentaDestinoId: cuentaA }))).toBe('no_encontrado');
    expect(codigoDe(await B.dueno.herramienta('cuenta_proveedor_guardar', { proveedorId: proveedorA, banco: 'bcp', tipoNumero: 'cuenta', numero: '11122233344455', titular: 'x' }))).toBe('no_encontrado');
  });

  it('la configuración de cada empresa es suya: cambiar la de B no mueve la de A', async () => {
    await confirmando(B.dueno, 'pagos_config_cambiar', { moneda: 'PEN', maxPorPagoCentimos: 250_000, maxPorDiaCentimos: 800_000, motivo: 'Prueba' });
    expect((await datosDe(B.lector, 'pagos_config_ver', {})).monedas[0].maxPorPagoCentimos).toBe(250_000);
    expect((await datosDe(A.lector, 'pagos_config_ver', {})).monedas[0].maxPorPagoCentimos).toBe(100_000);
  });
});

describe('la base también lo impide, sin pasar por las herramientas', () => {
  const tablas = ['cuentas_de_proveedor', 'pagos', 'lotes_de_pago', 'pago_eventos', 'pago_comprobantes', 'config_de_pagos'];

  it('desde B no se ve ninguna fila de A en ninguna de las tablas de pagos', async () => {
    for (const t of tablas) {
      const filas = await comoEmpresa(appPool, B.empresa, async (c) => (await c.query(`select tenant_id from registro.${t}`)).rows);
      expect(filas.every((f) => f.tenant_id === B.empresa), t).toBe(true);
      const deA = await comoEmpresa(appPool, B.empresa, async (c) => (await c.query(`select 1 from registro.${t} where tenant_id = $1`, [A.empresa])).rowCount);
      expect(deA, t).toBe(0);
    }
  });

  it('desde B no se cambia, borra ni inserta nada de A, ni poniendo la empresa de A en la fila', async () => {
    const cambia = (sql: string, params: unknown[] = []) => comoEmpresa(appPool, B.empresa, async (c) => (await c.query(sql, params)).rowCount);
    expect(await cambia(`update registro.pagos set concepto = 'robado' where id = $1`, [pagoA.id])).toBe(0);
    expect(await cambia(`update registro.cuentas_de_proveedor set estado = 'inactiva' where id = $1`, [cuentaA])).toBe(0);
    await expect(cambia(`insert into registro.pago_eventos (tenant_id, entidad, pago_id, accion, usuario_id) values ($1, 'pago', $2, 'aprobado', 'x')`, [A.empresa, pagoA.id])).rejects.toThrow();
    await expect(cambia(`insert into registro.config_de_pagos (tenant_id, moneda) values ($1, 'PEN')`, [A.empresa])).rejects.toThrow();
    expect((await datosDe(A.dueno, 'pago_ver', { id: pagoA.id })).pago).toMatchObject({ concepto: 'Resmas A4', estado: 'pendiente' });
  });

  it('un hecho de B no puede apuntar a un pago de A (la clave compuesta lo impide)', async () => {
    const huella = comoEmpresa(appPool, B.empresa, (c) => c.query(`insert into registro.pago_eventos (tenant_id, entidad, pago_id, accion, usuario_id) values ($1, 'pago', $2, 'aprobado', 'x')`, [B.empresa, pagoA.id]));
    await expect(huella).rejects.toThrow();
  });

  it('el número cifrado de A no se puede leer como B ni la clave de A abre lo de B', async () => {
    const filasB = await comoEmpresa(appPool, B.empresa, async (c) => (await c.query(`select numero_cifrado from registro.cuentas_de_proveedor`)).rows);
    expect(JSON.stringify(filasB)).not.toContain(NUMERO_DE_CUENTA);
    const filaA = await comoEmpresa(appPool, A.empresa, async (c) => (await c.query(`select numero_cifrado from registro.cuentas_de_proveedor where id = $1`, [cuentaA])).rows[0]);
    expect(filaA.numero_cifrado).not.toContain(NUMERO_DE_CUENTA);
  });
});
