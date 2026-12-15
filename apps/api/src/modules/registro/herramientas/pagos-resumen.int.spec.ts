import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirPool } from '../../../pruebas/base-de-pruebas.js';
import { asegurarClaveDeCifrado } from '../../../pruebas/clave-de-cifrado.js';
import { armar, cajaDe, pagoAprobado } from './pruebas-de-lotes.js';
import { crearEquipo, cuentaVerificada, programar, proveedorDe, type Equipo } from './pruebas-de-pagos.js';
import { codigoDe, confirmando, datosDe, diaMas, HOY } from './pruebas-de-registro.js';

// El resumen de pagos (conteos y sumas por moneda, gasto por categoría) y el historial paginado con filtros.

let app: AppDePruebas;
let appPool: pg.Pool;
let E: Equipo;
let proveedor: string;
let cuenta: string;
let caja: string;
const pendientes: any[] = [];
let enLote: any;
let pagado: any;
let vencido: any;
let aprobadoSolo: any;

beforeAll(async () => {
  asegurarClaveDeCifrado();
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  E = await crearEquipo(app, 'Resumen A');
  proveedor = await proveedorDe(E.dueno, 'Papelera Lima');
  cuenta = await cuentaVerificada(E.dueno, E.beto, proveedor);
  caja = await cajaDe(E.dueno);
  await confirmando(E.dueno, 'pagos_config_cambiar', { moneda: 'PEN', maxPorPagoCentimos: 100_000, maxPorDiaCentimos: 50_000_000, motivo: 'Pruebas de resumen' });
  const marco = { proveedor, cuenta };
  // Dos pendientes (1 000 y 2 000), un aprobado (3 000), uno en lote (4 000), uno pagado (5 000) y uno vencido pendiente (6 000).
  for (const monto of [1_000, 2_000]) {
    const deuda = await datosDe(E.dueno, 'deuda_crear', { tipo: 'por_pagar', contactoId: proveedor, concepto: 'Insumos', totalCentimos: monto, venceEn: diaMas(7) });
    pendientes.push((await programar(E.dueno, { deudaId: deuda.id, cuentaDestinoId: cuenta, confirmarDuplicado: true })).pago);
  }
  aprobadoSolo = await pagoAprobado(marco, E.dueno, E.beto, 3_000);
  enLote = await pagoAprobado(marco, E.dueno, E.beto, 4_000);
  pagado = await pagoAprobado(marco, E.dueno, E.beto, 5_000);
  await armar(E.carla, [enLote.id]);
  const lotePagado = (await armar(E.carla, [pagado.id], { cuentaId: caja })).lote;
  const r = await E.dueno.herramienta('pago_marcar_pagado', { id: pagado.id, numeroDeOperacion: 'OP-5', cuentaId: caja });
  expect(r.cuerpo.ok, JSON.stringify(r.cuerpo)).toBe(true);
  expect(lotePagado.id).toBeTruthy();
  const vieja = await datosDe(E.dueno, 'deuda_crear', { tipo: 'por_pagar', contactoId: proveedor, concepto: 'Servicio atrasado', totalCentimos: 6_000, fecha: diaMas(-20), venceEn: diaMas(-5) });
  vencido = (await programar(E.dueno, { deudaId: vieja.id, cuentaDestinoId: cuenta, confirmarDuplicado: true })).pago;
});
afterAll(async () => {
  await app.cerrar();
  await appPool.end();
});

describe('pagos_resumen', () => {
  it('cuenta lo pendiente, aprobado, en lote, pagado y vencido por moneda', async () => {
    const r = await datosDe(E.lector, 'pagos_resumen', {});
    expect(r.hoy).toBe(HOY.dia);
    const pen = r.monedas.find((m: any) => m.moneda === 'PEN');
    expect(pen).toEqual({
      moneda: 'PEN',
      pendientePorAprobar: { cantidad: 3, montoCentimos: 1_000 + 2_000 + 6_000 },
      aprobadoSinPagar: { cantidad: 1, montoCentimos: 3_000 },
      enLote: { cantidad: 1, montoCentimos: 4_000 },
      pagadoHoy: { cantidad: 1, montoCentimos: 5_000 },
      pagadoEstaSemana: { cantidad: 1, montoCentimos: 5_000 },
      vencidos: { cantidad: 1, montoCentimos: 6_000 },
    });
    const usd = r.monedas.find((m: any) => m.moneda === 'USD');
    expect(usd.pendientePorAprobar).toEqual({ cantidad: 0, montoCentimos: 0 });
    // La semana va de lunes a hoy.
    expect(r.semanaDesde <= HOY.dia).toBe(true);
    expect(new Date(`${r.semanaDesde}T12:00:00Z`).getUTCDay()).toBe(1);
  });

  it('el gasto por categoría suma lo pagado en el rango, por la categoría del movimiento', async () => {
    const r = await datosDe(E.lector, 'pagos_resumen', {});
    expect(r.gastoDesde).toBe(`${HOY.dia.slice(0, 8)}01`);
    expect(r.gastoHasta).toBe(HOY.dia);
    expect(r.gastoPorCategoria).toEqual([{ categoriaId: expect.any(String), categoria: 'Pagos', moneda: 'PEN', cantidad: 1, montoCentimos: 5_000 }]);
    const vacio = await datosDe(E.lector, 'pagos_resumen', { desde: diaMas(-400), hasta: diaMas(-300) });
    expect(vacio.gastoPorCategoria).toEqual([]);
    expect(codigoDe(await E.lector.herramienta('pagos_resumen', { desde: diaMas(2), hasta: diaMas(1) }))).toBe('argumentos_invalidos');
  });

  it('si se anula el movimiento de un pago pagado, deja de contar como pagado', async () => {
    const otro = await pagoAprobado({ proveedor, cuenta }, E.dueno, E.beto, 7_000);
    await armar(E.carla, [otro.id], { cuentaId: caja });
    const hecho = (await E.dueno.herramienta('pago_marcar_pagado', { id: otro.id, numeroDeOperacion: 'OP-7', cuentaId: caja })).cuerpo.datos;
    expect((await datosDe(E.lector, 'pagos_resumen', {})).monedas[0].pagadoHoy.montoCentimos).toBe(12_000);
    const anulado = (await confirmando(E.dueno, 'movimiento_anular', { id: hecho.movimientoId, motivo: 'Se registró por error' })).respuesta;
    expect(anulado.cuerpo.ok, JSON.stringify(anulado.cuerpo)).toBe(true);
    expect((await datosDe(E.lector, 'pagos_resumen', {})).monedas[0].pagadoHoy.montoCentimos).toBe(5_000);
  });
});

describe('pagos_historial', () => {
  it('solo lo ve quien aprueba pagos o configura; el lector no', async () => {
    expect(codigoDe(await E.lector.herramienta('pagos_historial', {}))).toBe('sin_permiso');
    expect((await datosDe(E.beto, 'pagos_historial', {})).items.length).toBeGreaterThan(0);
  });

  it('filtra por pago, persona, acción y fecha, del más reciente al más antiguo', async () => {
    const delPago = (await datosDe(E.dueno, 'pagos_historial', { pagoId: pagado.id })).items;
    expect(delPago.map((e: any) => e.accion)).toEqual(['pagado', 'en_lote', 'aprobado', 'programado']);
    expect(delPago.every((e: any) => e.pagoId === pagado.id)).toBe(true);
    const aprobaciones = (await datosDe(E.dueno, 'pagos_historial', { accion: 'aprobado', hechoPor: E.beto.usuarioId })).items;
    expect(aprobaciones.length).toBeGreaterThanOrEqual(4);
    expect(aprobaciones.every((e: any) => e.accion === 'aprobado' && e.usuarioId === E.beto.usuarioId)).toBe(true);
    expect((await datosDe(E.dueno, 'pagos_historial', { accion: 'aprobado', hechoPor: E.carla.usuarioId })).items).toEqual([]);
    const hoy = (await datosDe(E.dueno, 'pagos_historial', { desde: HOY.dia, hasta: HOY.dia, accion: 'lote_armado' })).items;
    expect(hoy.length).toBeGreaterThanOrEqual(2);
    expect(hoy.every((e: any) => e.accion === 'lote_armado')).toBe(true);
    expect((await datosDe(E.dueno, 'pagos_historial', { desde: diaMas(1) })).items).toEqual([]);
    expect((await datosDe(E.dueno, 'pagos_historial', { hasta: diaMas(-1) })).items).toEqual([]);
    expect((await datosDe(E.dueno, 'pagos_historial', { entidad: 'cuenta' })).items.every((e: any) => e.entidad === 'cuenta')).toBe(true);
    const delLote = (await datosDe(E.dueno, 'pagos_historial', { loteId: hoy[0].loteId })).items;
    expect(delLote.length).toBeGreaterThanOrEqual(2);
  });

  it('pagina con cursor sin repetir ni saltar hechos', async () => {
    const todos: string[] = [];
    let cursor: string | undefined;
    let paginas = 0;
    do {
      const r = await datosDe(E.dueno, 'pagos_historial', { limite: 7, cursor });
      todos.push(...r.items.map((e: any) => e.id));
      cursor = r.siguiente ?? undefined;
      paginas += 1;
    } while (cursor && paginas < 50);
    expect(new Set(todos).size).toBe(todos.length);
    const completo = (await datosDe(E.dueno, 'pagos_historial', { limite: 100 })).items.map((e: any) => e.id);
    expect(todos).toEqual(completo.slice(0, todos.length));
    expect(paginas).toBeGreaterThan(1);
    expect(codigoDe(await E.dueno.herramienta('pagos_historial', { cursor: 'no-es-un-cursor' }))).toBe('argumentos_invalidos');
  });

  it('el historial nunca trae números de cuenta', async () => {
    const todo = JSON.stringify((await datosDe(E.dueno, 'pagos_historial', { limite: 100 })).items);
    expect(todo).not.toContain('19412345670123');
    expect(pendientes.length + (vencido ? 1 : 0) + (aprobadoSolo ? 1 : 0)).toBe(4);
  });
});
