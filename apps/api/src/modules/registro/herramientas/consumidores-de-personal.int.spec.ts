import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { Relevo } from '../../../core/eventos/relevo.js';
import { abrirSesion, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirPool, comoEmpresa } from '../../../pruebas/base-de-pruebas.js';
import { datosDe, diaMas } from './pruebas-de-registro.js';

// Consumidores de los eventos de Personal (pagos al personal y adelanto anulado): solo proponen en la bandeja (R5).
// El egreso lo registra la persona que aprueba; al anular, se retira la propuesta o se propone anular el egreso.

let app: AppDePruebas;
let appPool: pg.Pool;
let sistema: pg.Pool;
let relevo: Relevo;
let dueno: Sesion;
let ajeno: Sesion;
let A: string;
let futuro = Date.now() + 3_600_000;

const emitir = (tipo: string, carga: Record<string, unknown>) =>
  comoEmpresa(appPool, A, async (c) => (await c.query(`insert into core.eventos_salida (tenant_id, tipo, carga) values ($1, $2, $3::jsonb) returning id`, [A, tipo, JSON.stringify(carga)])).rows[0].id as string, { confirmar: true });
async function drenar() {
  futuro += 600_000;
  for (let i = 0; i < 400; i++) if ((await relevo.procesarLote(new Date(futuro))).reservados === 0) return;
  throw new Error('El relevo no terminó de drenar.');
}
const borradores = async (origenRef: string, s: Sesion = dueno) => (await datosDe(s, 'borradores_listar', { modulo: 'registro', limite: 100 })).items.filter((b: any) => b.origenRef === origenRef);
const pendientes = async (origenRef: string) => (await borradores(origenRef)).filter((b: any) => b.estado === 'pendiente');
const movimientos = () => comoEmpresa(appPool, A, async (c) => (await c.query(`select * from registro.movimientos`)).rows);
const pagado = (pagoId: string, extra: Record<string, unknown> = {}) => ({ pagoId, codigo: 'PP-2026-0007', montoCentimos: 33_000, fecha: diaMas(0), medioDePago: 'yape', ...extra });

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  sistema = abrirPool('sistema');
  [dueno, ajeno] = await Promise.all(['Dueña', 'Ajena'].map((n) => abrirSesion(app, n)));
  A = await crearEmpresa(dueno, 'Consumidores de personal A');
  await crearEmpresa(ajeno, 'Consumidores de personal B');
  await datosDe(dueno, 'registro_iniciar');
  await datosDe(ajeno, 'registro_iniciar');
  relevo = app.obtener(Relevo);
});
afterAll(async () => {
  await app.cerrar();
  await Promise.all([appPool.end(), sistema.end()]);
});

describe('pago_personal.pagado', () => {
  const pagoId = randomUUID();
  const ref = `pago_personal:${pagoId}`;

  it('deja UN borrador de egreso en «Sueldos» con su medio y sin mover la caja; la reentrega no duplica', { timeout: 120_000 }, async () => {
    const antes = (await movimientos()).length;
    const eventoId = await emitir('pago_personal.pagado', pagado(pagoId));
    await drenar();
    const lista = await borradores(ref);
    expect(lista).toHaveLength(1);
    const sueldos = (await datosDe(dueno, 'categorias_listar', { tipo: 'egreso' })).items.find((c: any) => c.nombre === 'Sueldos');
    expect(lista[0]).toMatchObject({
      herramienta: 'movimiento_registrar', modulo: 'registro', estado: 'pendiente', origen: 'modulo', origenRef: ref, propuestoPor: 'sistema',
      resumen: 'Registrar el egreso de S/ 330.00 por el pago de personal PP-2026-0007',
      args: { tipo: 'egreso', montoCentimos: 33_000, fecha: diaMas(0), categoriaId: sueldos.id, medioDePago: 'yape', descripcion: 'Pago de personal PP-2026-0007', origen: 'modulo', origenRef: ref },
    });
    expect(JSON.stringify(lista[0])).not.toContain('colaborador');
    expect(await movimientos()).toHaveLength(antes);
    await sistema.query('update core.eventos_salida set procesado_en = null where id = $1', [eventoId]);
    await drenar();
    expect(await borradores(ref)).toHaveLength(1);
    expect(await borradores(ref, ajeno)).toEqual([]);
  });

  it('un pago que se fue entero en adelantos (monto cero) no propone nada', { timeout: 120_000 }, async () => {
    const id = randomUUID();
    await emitir('pago_personal.pagado', pagado(id, { montoCentimos: 0 }));
    await drenar();
    expect(await borradores(`pago_personal:${id}`)).toEqual([]);
  });

  it('aprobar el borrador registra el egreso; otra entrega del evento ya no propone nada', { timeout: 120_000 }, async () => {
    const [b] = await pendientes(ref);
    const r = await datosDe(dueno, 'borrador_aprobar', { id: b.id });
    expect(r.resultado).toMatchObject({ tipo: 'egreso', montoCentimos: 33_000, origen: 'modulo', medioDePago: 'yape', descripcion: 'Pago de personal PP-2026-0007' });
    await emitir('pago_personal.pagado', pagado(pagoId));
    await drenar();
    expect(await pendientes(ref)).toEqual([]);
  });

  it('anulado el pago con el egreso ya registrado: propone anular ese egreso, con prioridad alta y una sola vez', { timeout: 120_000 }, async () => {
    const egreso = (await movimientos()).find((m: any) => m.origen_ref === ref);
    const eventoId = await emitir('pago_personal.anulado', { pagoId, codigo: 'PP-2026-0007' });
    await drenar();
    const lista = await pendientes(ref);
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ herramienta: 'movimiento_anular', prioridad: 'alta', propuestoPor: 'sistema', args: { id: egreso.id, motivo: 'Se anuló el pago de personal PP-2026-0007' } });
    expect(lista[0].resumen).toMatch(/^Anular el egreso .+: se anuló el pago de personal PP-2026-0007$/);
    await sistema.query('update core.eventos_salida set procesado_en = null where id = $1', [eventoId]);
    await drenar();
    expect(await pendientes(ref)).toHaveLength(1);
    // El consumidor no anuló nada por su cuenta.
    expect((await movimientos()).find((m: any) => m.id === egreso.id).anulado_en ?? null).toBeNull();
  });
});

describe('pago_personal.anulado y adelanto.anulado con el egreso aún propuesto', () => {
  it('anulado el pago antes de aprobar: se retira la propuesta y no queda nada por hacer', { timeout: 120_000 }, async () => {
    const pagoId = randomUUID();
    const ref = `pago_personal:${pagoId}`;
    await emitir('pago_personal.pagado', pagado(pagoId, { codigo: 'PP-2026-0008' }));
    await drenar();
    expect(await pendientes(ref)).toHaveLength(1);
    await emitir('pago_personal.anulado', { pagoId, codigo: 'PP-2026-0008' });
    await drenar();
    expect(await pendientes(ref)).toEqual([]);
    const [retirado] = await borradores(ref);
    expect(retirado).toMatchObject({ herramienta: 'movimiento_registrar', estado: 'descartado' });
    expect((await movimientos()).some((m: any) => m.origen_ref === ref)).toBe(false);
  });

  it('un pago anulado sin egreso ni propuesta no hace nada', { timeout: 120_000 }, async () => {
    const pagoId = randomUUID();
    await emitir('pago_personal.anulado', { pagoId, codigo: 'PP-2026-0009' });
    await drenar();
    expect(await borradores(`pago_personal:${pagoId}`)).toEqual([]);
  });

  it('adelanto anulado: retira su egreso propuesto; si ya se registró, propone anularlo', { timeout: 120_000 }, async () => {
    const sinAprobar = randomUUID();
    const aprobado = randomUUID();
    const colaboradorId = randomUUID();
    for (const adelantoId of [sinAprobar, aprobado]) await emitir('adelanto.registrado', { adelantoId, colaboradorId, montoCentimos: 15_000, fecha: diaMas(0), medioDePago: 'plin' });
    await drenar();
    const [b] = await pendientes(`adelanto:${aprobado}`);
    expect(b.args.medioDePago).toBe('plin');
    await datosDe(dueno, 'borrador_aprobar', { id: b.id });
    for (const adelantoId of [sinAprobar, aprobado]) await emitir('adelanto.anulado', { adelantoId, colaboradorId, montoCentimos: 15_000 });
    await drenar();
    expect(await pendientes(`adelanto:${sinAprobar}`)).toEqual([]);
    const propuesta = await pendientes(`adelanto:${aprobado}`);
    expect(propuesta).toHaveLength(1);
    expect(propuesta[0]).toMatchObject({ herramienta: 'movimiento_anular', prioridad: 'alta', args: { motivo: 'Se anuló el adelanto de sueldo' } });
    expect(JSON.stringify(propuesta[0])).not.toContain(colaboradorId);
    // Aprobar la propuesta anula el egreso.
    const pide = await dueno.herramienta('borrador_aprobar', { id: propuesta[0].id });
    expect(pide.cuerpo.requiereConfirmacion.resumen).toMatch(/Anularás el egreso/);
    await datosDe(dueno, 'borrador_aprobar', { id: propuesta[0].id, confirmacion: pide.cuerpo.requiereConfirmacion.token });
    expect((await movimientos()).find((m: any) => m.origen_ref === `adelanto:${aprobado}`).anulado_en).not.toBeNull();
  });

  it('un adelanto registrado sin medio (evento anterior a Pagos) sigue proponiendo su egreso', { timeout: 120_000 }, async () => {
    const adelantoId = randomUUID();
    await emitir('adelanto.registrado', { adelantoId, colaboradorId: randomUUID(), montoCentimos: 1_000, fecha: diaMas(0) });
    await drenar();
    const [b] = await pendientes(`adelanto:${adelantoId}`);
    expect(b.args).not.toHaveProperty('medioDePago');
  });
});

describe('adelanto.devuelto y adelanto.devolucion_anulada', () => {
  const devuelto = (devolucionId: string) => ({ devolucionId, adelantoId: randomUUID(), codigo: 'ADE-2026-0004', montoCentimos: 4_000, fecha: diaMas(0), medioDePago: 'efectivo' });

  it('la devolución propone UN ingreso en «Otros ingresos», sin mover la caja ni nombrar a nadie; la reentrega no duplica', { timeout: 120_000 }, async () => {
    const id = randomUUID();
    const ref = `devolucion_adelanto:${id}`;
    const antes = (await movimientos()).length;
    const eventoId = await emitir('adelanto.devuelto', devuelto(id));
    await drenar();
    const lista = await borradores(ref);
    expect(lista).toHaveLength(1);
    const categoria = (await datosDe(dueno, 'categorias_listar', { tipo: 'ingreso' })).items.find((c: any) => c.nombre === 'Otros ingresos');
    expect(lista[0]).toMatchObject({
      herramienta: 'movimiento_registrar', estado: 'pendiente', origen: 'modulo', origenRef: ref, propuestoPor: 'sistema',
      resumen: 'Registrar el ingreso de S/ 40.00 por la devolución del adelanto ADE-2026-0004',
      args: { tipo: 'ingreso', montoCentimos: 4_000, fecha: diaMas(0), categoriaId: categoria.id, medioDePago: 'efectivo', descripcion: 'Devolución del adelanto ADE-2026-0004' },
    });
    expect(JSON.stringify(lista[0])).not.toContain('colaborador');
    expect(await movimientos()).toHaveLength(antes);
    await sistema.query('update core.eventos_salida set procesado_en = null where id = $1', [eventoId]);
    await drenar();
    expect(await borradores(ref)).toHaveLength(1);
  });

  it('anulada la devolución: retira el ingreso propuesto o, si ya se registró, propone anularlo', { timeout: 120_000 }, async () => {
    const sinAprobar = randomUUID();
    const aprobada = randomUUID();
    for (const id of [sinAprobar, aprobada]) await emitir('adelanto.devuelto', devuelto(id));
    await drenar();
    const [b] = await pendientes(`devolucion_adelanto:${aprobada}`);
    expect((await datosDe(dueno, 'borrador_aprobar', { id: b.id })).resultado).toMatchObject({ tipo: 'ingreso', montoCentimos: 4_000 });
    for (const devolucionId of [sinAprobar, aprobada]) await emitir('adelanto.devolucion_anulada', { devolucionId, codigo: 'ADE-2026-0004' });
    await drenar();
    expect(await pendientes(`devolucion_adelanto:${sinAprobar}`)).toEqual([]);
    expect((await borradores(`devolucion_adelanto:${sinAprobar}`))[0]).toMatchObject({ herramienta: 'movimiento_registrar', estado: 'descartado' });
    const propuesta = await pendientes(`devolucion_adelanto:${aprobada}`);
    expect(propuesta).toHaveLength(1);
    expect(propuesta[0]).toMatchObject({ herramienta: 'movimiento_anular', prioridad: 'alta', args: { motivo: 'Se anuló la devolución del adelanto ADE-2026-0004' } });
    expect(propuesta[0].resumen).toMatch(/^Anular el ingreso .+: se anuló la devolución del adelanto ADE-2026-0004$/);
  });
});
