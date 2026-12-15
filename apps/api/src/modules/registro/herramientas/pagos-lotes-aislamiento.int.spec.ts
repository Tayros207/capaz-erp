import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirPool, comoEmpresa } from '../../../pruebas/base-de-pruebas.js';
import { asegurarClaveDeCifrado } from '../../../pruebas/clave-de-cifrado.js';
import { armar, cajaDe, PNG, pagoAprobado } from './pruebas-de-lotes.js';
import { crearEquipo, cuentaVerificada, eventosDePagos, NUMERO_DE_CUENTA, proveedorDe, type Equipo } from './pruebas-de-pagos.js';
import { codigoDe, confirmando, datosDe } from './pruebas-de-registro.js';

// Con dos empresas, una no ve, arma, exporta, paga ni anula nada de la otra, aunque cambie los identificadores.

const NUMERO_DE_B = '55544433322211';
let app: AppDePruebas;
let appPool: pg.Pool;
let A: Equipo;
let B: Equipo;
let cajaA: string;
let cajaB: string;
let loteA: any;
let pagoPagadoA: any;
let pagoEnLoteA: any;
let pagoAprobadoA: any;
let loteB: any;
let pagoB: any;
let pagoAprobadoB: any;

beforeAll(async () => {
  asegurarClaveDeCifrado();
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  [A, B] = await Promise.all([crearEquipo(app, 'Lotes Aislamiento A'), crearEquipo(app, 'Lotes Aislamiento B')]);
  for (const E of [A, B]) await confirmando(E.dueno, 'pagos_config_cambiar', { moneda: 'PEN', maxPorPagoCentimos: 100_000, maxPorDiaCentimos: 50_000_000, motivo: 'Pruebas' });
  cajaA = await cajaDe(A.dueno);
  cajaB = await cajaDe(B.dueno);
  const provA = await proveedorDe(A.dueno, 'Papelera Lima');
  const cuentaA = await cuentaVerificada(A.dueno, A.beto, provA);
  pagoPagadoA = await pagoAprobado({ proveedor: provA, cuenta: cuentaA }, A.dueno, A.beto, 20_000);
  pagoEnLoteA = await pagoAprobado({ proveedor: provA, cuenta: cuentaA }, A.dueno, A.beto, 30_000);
  pagoAprobadoA = await pagoAprobado({ proveedor: provA, cuenta: cuentaA }, A.dueno, A.beto, 15_000);
  loteA = (await armar(A.carla, [pagoPagadoA.id, pagoEnLoteA.id], { cuentaId: cajaA })).lote;
  await confirmando(A.carla, 'lote_exportar', { id: loteA.id });
  await A.dueno.herramienta('pago_marcar_pagado', { id: pagoPagadoA.id, numeroDeOperacion: 'OP-A', archivo: PNG, cuentaId: cajaA });
  const provB = await proveedorDe(B.dueno, 'Proveedor de B');
  const cuentaB = await cuentaVerificada(B.dueno, B.beto, provB, { numero: NUMERO_DE_B });
  pagoB = await pagoAprobado({ proveedor: provB, cuenta: cuentaB }, B.dueno, B.beto, 40_000);
  pagoAprobadoB = await pagoAprobado({ proveedor: provB, cuenta: cuentaB }, B.dueno, B.beto, 10_000);
  loteB = (await armar(B.carla, [pagoB.id], { cuentaId: cajaB })).lote;
});
afterAll(async () => {
  await app.cerrar();
  await appPool.end();
});

describe('la otra empresa no ve nada de mis lotes', () => {
  it('las listas, el resumen y el historial de B no traen nada de A, y viceversa', async () => {
    expect((await datosDe(B.lector, 'lotes_listar', {})).items.map((l: any) => l.id)).toEqual([loteB.id]);
    expect((await datosDe(A.lector, 'lotes_listar', {})).items.map((l: any) => l.id)).toEqual([loteA.id]);
    const hechosB = (await datosDe(B.dueno, 'pagos_historial', { limite: 100 })).items;
    expect(hechosB.length).toBeGreaterThan(0);
    expect(hechosB.every((e: any) => e.usuarioId !== A.carla.usuarioId && e.loteId !== loteA.id && e.pagoId !== pagoEnLoteA.id)).toBe(true);
    const resumenB = (await datosDe(B.lector, 'pagos_resumen', {})).monedas[0];
    expect(resumenB).toMatchObject({ enLote: { cantidad: 1, montoCentimos: 40_000 }, aprobadoSinPagar: { cantidad: 1, montoCentimos: 10_000 }, pagadoHoy: { cantidad: 0 } });
    const resumenA = (await datosDe(A.lector, 'pagos_resumen', {})).monedas[0];
    expect(resumenA).toMatchObject({ enLote: { cantidad: 1, montoCentimos: 30_000 }, pagadoHoy: { cantidad: 1, montoCentimos: 20_000 } });
    expect((await datosDe(B.dueno, 'pagos_historial', { loteId: loteA.id })).items).toEqual([]);
  });

  it('con el identificador de A, B recibe «no existe» y no ve ni un dato', async () => {
    for (const [nombre, args] of [
      ['lote_ver', { id: loteA.id }],
      ['lote_sacar_pago', { loteId: loteA.id, pagoId: pagoEnLoteA.id, motivo: 'robado' }],
      ['lote_sacar_pago', { loteId: loteB.id, pagoId: pagoEnLoteA.id, motivo: 'robado' }],
      ['lote_anular', { id: loteA.id, motivo: 'robado' }],
      ['pago_marcar_pagado', { id: pagoEnLoteA.id, numeroDeOperacion: 'x', cuentaId: cajaB }],
      ['pago_marcar_fallido', { id: pagoEnLoteA.id, motivo: 'robado' }],
      ['pago_comprobante_subir', { pagoId: pagoEnLoteA.id, tipo: 'factura', numeroDeOperacion: 'x' }],
      ['pago_comprobantes_ver', { pagoId: pagoPagadoA.id, incluirArchivo: true }],
    ] as const) {
      const r = await B.dueno.herramienta(nombre, args);
      expect(codigoDe(r), nombre).toBe('no_encontrado');
      expect(JSON.stringify(r.cuerpo), nombre).not.toContain('Papelera');
    }
  });

  it('B no exporta el lote de A: la confirmación ni se ofrece y no sale ningún número', async () => {
    const r = await B.dueno.herramienta('lote_exportar', { id: loteA.id });
    expect(codigoDe(r)).toBe('no_encontrado');
    expect(JSON.stringify(r.cuerpo)).not.toContain(NUMERO_DE_CUENTA);
    expect(codigoDe((await confirmando(B.beto, 'lote_exportar', { id: loteA.id })).respuesta)).toBe('no_encontrado');
  });

  it('B no arma un lote con pagos de A, ni mezclados con los suyos, ni paga desde una cuenta de A', async () => {
    const lotesAntes = (await datosDe(B.lector, 'lotes_listar', {})).items.length;
    expect(codigoDe(await B.carla.herramienta('lote_armar', { pagoIds: [pagoAprobadoA.id] }))).toBe('no_encontrado');
    expect(codigoDe(await B.carla.herramienta('lote_armar', { pagoIds: [pagoAprobadoB.id, pagoAprobadoA.id] }))).toBe('no_encontrado');
    expect(codigoDe(await B.carla.herramienta('lote_armar', { pagoIds: [pagoAprobadoB.id], cuentaId: cajaA }))).toBe('no_encontrado');
    expect((await datosDe(B.lector, 'lotes_listar', {})).items).toHaveLength(lotesAntes);
    expect((await datosDe(B.lector, 'pago_ver', { id: pagoAprobadoB.id })).pago).toMatchObject({ estado: 'aprobado', loteId: null });
    expect(codigoDe(await B.dueno.herramienta('pago_marcar_pagado', { id: pagoB.id, numeroDeOperacion: 'x', cuentaId: cajaA }))).toBe('no_encontrado');
    expect((await datosDe(B.lector, 'pago_ver', { id: pagoB.id })).pago.estado).toBe('en_lote');
  });

  it('la exportación de B trae solo las cuentas de B', async () => {
    const exp = (await confirmando(B.carla, 'lote_exportar', { id: loteB.id })).respuesta.cuerpo.datos;
    expect(exp.archivo.contenido).toContain(NUMERO_DE_B);
    expect(exp.archivo.contenido).not.toContain(NUMERO_DE_CUENTA);
    expect(exp.archivo.contenido).not.toContain('Papelera Lima,');
    expect(exp.imprimible.filas).toHaveLength(1);
  });

  it('nada de lo anterior tocó el lote de A ni dejó hechos en A', async () => {
    const lote = await datosDe(A.lector, 'lote_ver', { id: loteA.id });
    expect(lote.lote).toMatchObject({ estado: 'exportado', cantidadDePagos: 2, cantidadPagados: 1 });
    expect(lote.pagos.map((p: any) => p.estado).sort()).toEqual(['en_lote', 'pagado']);
    const hechos = (await eventosDePagos(appPool, A.empresa)).map((e) => e.accion);
    expect(hechos.filter((a) => a === 'exportado')).toHaveLength(3); // uno del lote y uno por cada uno de sus dos pagos
    expect(hechos.filter((a) => a === 'fallo' || a === 'lote_anulado' || a === 'sacado_del_lote')).toEqual([]);
    expect((await datosDe(A.lector, 'pago_comprobantes_ver', { pagoId: pagoPagadoA.id })).items).toHaveLength(1);
  });
});

describe('la base también lo impide, sin pasar por las herramientas', () => {
  it('desde B no se ve ninguna fila de lotes ni de comprobantes de A', async () => {
    for (const t of ['lotes_de_pago', 'pagos', 'pago_comprobantes', 'pago_eventos']) {
      const deA = await comoEmpresa(appPool, B.empresa, async (c) => (await c.query(`select 1 from registro.${t} where tenant_id = $1`, [A.empresa])).rowCount);
      expect(deA, t).toBe(0);
    }
  });

  it('desde B no se cambia, borra ni inserta un lote de A, ni se apunta un pago de B a un lote de A', async () => {
    const corre = (sql: string, params: unknown[] = []) => comoEmpresa(appPool, B.empresa, async (c) => (await c.query(sql, params)).rowCount);
    expect(await corre(`update registro.lotes_de_pago set estado = 'anulado' where id = $1`, [loteA.id])).toBe(0);
    expect(await corre(`delete from registro.lotes_de_pago where id = $1`, [loteA.id])).toBe(0);
    await expect(corre(`insert into registro.lotes_de_pago (tenant_id, numero, anio, fecha, moneda, creado_por) values ($1, 999, 2026, current_date, 'PEN', 'x')`, [A.empresa])).rejects.toThrow();
    await expect(corre(`update registro.pagos set lote_id = $1 where id = $2`, [loteA.id, pagoAprobadoB.id])).rejects.toThrow();
    await expect(corre(`insert into registro.pago_comprobantes (tenant_id, pago_id, tipo, numero_de_operacion, subido_por) values ($1, $2, 'factura', 'x', 'x')`, [B.empresa, pagoEnLoteA.id])).rejects.toThrow();
    await expect(corre(`insert into registro.pago_eventos (tenant_id, entidad, lote_id, accion, usuario_id) values ($1, 'lote', $2, 'lote_anulado', 'x')`, [B.empresa, loteA.id])).rejects.toThrow();
    expect((await datosDe(A.lector, 'lote_ver', { id: loteA.id })).lote.estado).toBe('exportado');
  });
});
