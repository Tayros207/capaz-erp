import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { abrirPool, comoEmpresa } from '../../../pruebas/base-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirSesion, activarModulo, agregarMiembro, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { periodoQueContiene, sumarDias } from '../domain/periodo-de-pago.js';
import { auditoriaDe, codigo, confirmarCritica, crearColaborador, datos, hoyDe, mensaje } from './pruebas-de-personal.js';

// Pagos al personal por HTTP real, parte 2: los adelantos dentro de los pagos. El candado de los «adelantos anteriores»
// (ninguno se descuenta hasta que una persona confirme el paso), el saldo, las cuotas, cerrar a mano y anular.

let app: AppDePruebas;
let appPool: pg.Pool;
let dueno: Sesion;
let miembro: Sesion; // member de A: completo, todos
let ajeno: Sesion;
let empresaA: string;
let rosa: { id: string };
let luis: { id: string };
let semana: { desde: string; hasta: string };

const h = (s: Sesion, nombre: string, args: Record<string, unknown> = {}) => s.herramienta(nombre, args);
const adelanto = async (colaboradorId: string, montoCentimos: number, extra: Record<string, unknown> = {}) => datos(await h(dueno, 'adelanto_registrar', { colaboradorId, montoCentimos, ...extra }));
const preparar = (args: Record<string, unknown>) => h(dueno, 'pago_personal_preparar', { conceptos: [], baseCentimos: 35_000, ...args });
const descuento = (adelantoId: string, montoCentimos: number) => ({ clase: 'adelanto', adelantoId, montoCentimos });
const pantalla = async () => datos(await h(dueno, 'pagos_personal_periodo'));
const filaDe = async (id: string) => (await pantalla()).filas.find((f: any) => f.colaboradorId === id);
const verAdelanto = async (id: string) => datos(await h(dueno, 'adelantos_listar', { estado: 'todos', limite: 100 })).items.find((i: any) => i.id === id);
const semanaMas = (n: number) => ({ desde: sumarDias(semana.desde, 7 * n), hasta: sumarDias(semana.hasta, 7 * n) });
/** Deja un adelanto como los que ya existían antes de la migración: anterior y sin confirmar. */
const volverAnterior = (ids: string[]) =>
  comoEmpresa(appPool, empresaA, (c) => c.query('update personal.adelantos set anterior_sin_confirmar = true where id = any($1::uuid[])', [ids]), { confirmar: true });

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  [dueno, miembro, ajeno] = await Promise.all(['Dueña', 'Miembro', 'Ajena'].map((n) => abrirSesion(app, n)));
  empresaA = await crearEmpresa(dueno, 'Empresa A de pagos y adelantos');
  const empresaB = await crearEmpresa(ajeno, 'Empresa B de pagos y adelantos');
  await Promise.all([activarModulo(empresaA, 'personal'), activarModulo(empresaB, 'personal')]);
  await agregarMiembro(app, empresaA, miembro, { modulo: 'personal', nivel: 'completo', alcance: 'todos' });
  rosa = await crearColaborador(dueno, 'Rosa Mamani');
  luis = await crearColaborador(dueno, 'Luis Quispe');
  for (const c of [rosa, luis]) datos(await h(dueno, 'acuerdo_pago_fijar', { colaboradorId: c.id, periodo: 'semanal', montoCentimos: 35_000 }));
  semana = periodoQueContiene('semanal', await hoyDe(dueno));
});
afterAll(async () => {
  await app.cerrar();
  await appPool.end();
});

describe('adelantos anteriores: nada se descuenta hasta confirmar el paso', () => {
  let viejoQueSeDebe: any;
  let viejoYaDescontado: any;
  let preparadoAntes: any;

  it('la migración marca los adelantos que ya existían y deja los nuevos listos (valor por defecto de la columna)', async () => {
    const r = await comoEmpresa(appPool, empresaA, (c) => c.query(`select column_default from information_schema.columns where table_schema = 'personal' and table_name = 'adelantos' and column_name = 'anterior_sin_confirmar'`));
    expect(r.rows[0].column_default).toBe('false');
    const nuevo = await adelanto(luis.id, 500);
    expect(nuevo).toMatchObject({ situacion: 'por_descontar', saldoCentimos: 500 });
    datos(await confirmarCritica(dueno, 'adelanto_anular', { id: nuevo.id, motivo: 'solo para probar' }));
  });

  it('un adelanto anterior no aparece en la propuesta ni se acepta en un pago, ni al preparar ni al pagar', async () => {
    viejoQueSeDebe = await adelanto(rosa.id, 10_000);
    viejoYaDescontado = await adelanto(rosa.id, 4_000);
    // Un pago preparado mientras aún era descontable: al pagar se vuelve a comprobar.
    preparadoAntes = datos(await preparar({ colaboradorId: rosa.id, ...semana, conceptos: [descuento(viejoQueSeDebe.id, 10_000)] }));
    await volverAnterior([viejoQueSeDebe.id, viejoYaDescontado.id]);

    expect(mensaje(await h(dueno, 'pago_personal_pagar', { id: preparadoAntes.id }))).toMatch(/Adelantos anteriores.*Prepara el pago de nuevo/);
    expect(datos(await h(dueno, 'pago_personal_ver', { id: preparadoAntes.id })).estado).toBe('pendiente');
    datos(await h(dueno, 'pago_personal_descartar', { id: preparadoAntes.id }));

    const p = await pantalla();
    expect(p.adelantosAnteriores).toBe(2);
    const fila = p.filas.find((f: any) => f.colaboradorId === rosa.id);
    expect(fila.adelantos).toEqual([]);
    expect(fila.propuesta).toMatchObject({ descuentos: [], aPagarCentimos: 35_000 });
    for (const id of [viejoQueSeDebe.id, viejoYaDescontado.id]) {
      const r = await preparar({ colaboradorId: rosa.id, ...semana, conceptos: [descuento(id, 100)] });
      expect(codigo(r)).toBe('conflicto');
      expect(mensaje(r)).toMatch(/primero confirma el paso «Adelantos anteriores»/);
    }
    expect(await verAdelanto(viejoQueSeDebe.id)).toMatchObject({ situacion: 'por_confirmar', descontadoCentimos: 0 });
    // Sin tocar los anteriores sí se le puede pagar.
    const limpio = datos(await preparar({ colaboradorId: rosa.id, ...semana }));
    expect(limpio.aPagarCentimos).toBe(35_000);
    datos(await h(dueno, 'pago_personal_descartar', { id: limpio.id }));
  });

  it('adelantos_anteriores_ver los lista con su total', async () => {
    const r = datos(await h(dueno, 'adelantos_anteriores_ver'));
    expect(new Set(r.items.map((i: any) => i.id))).toEqual(new Set([viejoQueSeDebe.id, viejoYaDescontado.id]));
    expect(r.totalCentimos).toBe(14_000);
    expect(r.items.every((i: any) => i.situacion === 'por_confirmar')).toBe(true);
    expect(datos(await h(ajeno, 'adelantos_anteriores_ver'))).toEqual({ items: [], totalCentimos: 0 });
  });

  it('confirmar es crítica: los marcados «se deben» quedan por descontar y el resto se da por descontado, con su motivo', async () => {
    expect(codigo(await h(dueno, 'adelantos_anteriores_confirmar', { seDeben: [randomUUID()] }))).toBe('argumentos_invalidos');
    const args = { seDeben: [viejoQueSeDebe.id] };
    const pide = await h(dueno, 'adelantos_anteriores_confirmar', args);
    expect(pide.cuerpo.requiereConfirmacion.resumen).toMatch(/Darás por descontados 1 adelanto\(s\) anteriores \(S\/ 40\.00\) y quedarán por descontar 1 \(S\/ 100\.00\)/);
    expect((await pantalla()).adelantosAnteriores).toBe(2); // pedir la confirmación no cambia nada
    expect(datos(await confirmarCritica(dueno, 'adelantos_anteriores_confirmar', args))).toEqual({ dadosPorDescontados: 1, quedanPorDescontar: 1, porDescontarCentimos: 10_000 });
    expect(await verAdelanto(viejoQueSeDebe.id)).toMatchObject({ situacion: 'por_descontar', saldoCentimos: 10_000, saldadoEn: null });
    const cerrado = await verAdelanto(viejoYaDescontado.id);
    expect(cerrado).toMatchObject({ situacion: 'saldado', saldoCentimos: 0, estado: 'registrado', montoCentimos: 4_000, motivoSaldado: 'Descontado antes de usar Pagos' });
    expect(cerrado.saldadoEn).not.toBeNull();
    const p = await pantalla();
    expect(p.adelantosAnteriores).toBe(0);
    expect(p.filas.find((f: any) => f.colaboradorId === rosa.id).propuesta).toMatchObject({ aPagarCentimos: 25_000, descuentos: [{ adelantoId: viejoQueSeDebe.id, montoCentimos: 10_000 }] });
    expect(mensaje(await h(dueno, 'adelantos_anteriores_confirmar', { seDeben: [] }))).toMatch(/No hay adelantos anteriores/);
    expect(mensaje(await preparar({ colaboradorId: rosa.id, ...semana, conceptos: [descuento(viejoYaDescontado.id, 100)] }))).toMatch(/ya se dio por cerrado/);
    expect(JSON.stringify(await auditoriaDe(appPool, empresaA))).not.toContain('Rosa');
  });

  it('con la lista vacía, todos los anteriores se dan por descontados', async () => {
    const a = await adelanto(luis.id, 2_000);
    const b = await adelanto(luis.id, 3_000);
    await volverAnterior([a.id, b.id]);
    expect(datos(await confirmarCritica(dueno, 'adelantos_anteriores_confirmar', { seDeben: [] }))).toEqual({ dadosPorDescontados: 2, quedanPorDescontar: 0, porDescontarCentimos: 0 });
    expect((await filaDe(luis.id)).adelantos).toEqual([]);
  });
});

describe('saldo y cuotas', () => {
  it('el saldo baja con cada pago y vuelve al descartar; con cuota se propone la cuota', async () => {
    const a = await adelanto(luis.id, 60_000, { cuotaCentimos: 15_000, medioDePago: 'transferencia' });
    expect(a).toMatchObject({ cuotaCentimos: 15_000, medioDePago: 'transferencia', saldoCentimos: 60_000, situacion: 'por_descontar' });
    expect((await filaDe(luis.id)).propuesta).toMatchObject({ aPagarCentimos: 20_000, descuentos: [{ adelantoId: a.id, cuotaCentimos: 15_000, montoCentimos: 15_000, saldoCentimos: 60_000 }] });
    const p1 = datos(await preparar({ colaboradorId: luis.id, ...semana, conceptos: [descuento(a.id, 15_000)] }));
    expect(await verAdelanto(a.id)).toMatchObject({ descontadoCentimos: 15_000, saldoCentimos: 45_000, situacion: 'descontando' });
    datos(await h(dueno, 'pago_personal_descartar', { id: p1.id }));
    expect(await verAdelanto(a.id)).toMatchObject({ descontadoCentimos: 0, saldoCentimos: 60_000, situacion: 'por_descontar' });
    const p2 = datos(await preparar({ colaboradorId: luis.id, ...semana, conceptos: [descuento(a.id, 35_000)] }));
    expect(p2.aPagarCentimos).toBe(0);
    datos(await h(dueno, 'pago_personal_pagar', { id: p2.id }));
    // Dos pagos no descuentan entre los dos más de lo que queda.
    expect(mensaje(await preparar({ colaboradorId: luis.id, ...semanaMas(1), conceptos: [descuento(a.id, 25_001)] }))).toMatch(/solo le quedan S\/ 250\.00/);
    const p3 = datos(await preparar({ colaboradorId: luis.id, ...semanaMas(1), conceptos: [descuento(a.id, 25_000)] }));
    datos(await h(dueno, 'pago_personal_pagar', { id: p3.id }));
    expect(await verAdelanto(a.id)).toMatchObject({ descontadoCentimos: 60_000, saldoCentimos: 0, situacion: 'descontado' });
    expect(mensaje(await preparar({ colaboradorId: luis.id, ...semanaMas(2), conceptos: [descuento(a.id, 1)] }))).toMatch(/solo le quedan S\/ 0\.00/);
  });

  it('la cuota no puede pasar del monto del adelanto', async () => {
    expect(codigo(await h(dueno, 'adelanto_registrar', { colaboradorId: luis.id, montoCentimos: 1_000, cuotaCentimos: 1_001 }))).toBe('argumentos_invalidos');
    expect(codigo(await h(dueno, 'adelanto_registrar', { colaboradorId: luis.id, montoCentimos: 1_000, cuotaCentimos: 0 }))).toBe('argumentos_invalidos');
    expect(codigo(await h(dueno, 'adelanto_registrar', { colaboradorId: luis.id, montoCentimos: 1_000, medioDePago: 'cheque' }))).toBe('argumentos_invalidos');
  });

  it('dos pagos a la vez no descuentan dos veces el mismo saldo', async () => {
    const a = await adelanto(rosa.id, 5_000);
    const [x, y] = await Promise.all([
      preparar({ colaboradorId: rosa.id, ...semanaMas(5), conceptos: [descuento(a.id, 5_000)] }),
      preparar({ colaboradorId: rosa.id, ...semanaMas(6), conceptos: [descuento(a.id, 5_000)] }),
    ]);
    expect([x, y].filter((r) => r.cuerpo.ok)).toHaveLength(1);
    expect((await verAdelanto(a.id)).saldoCentimos).toBe(0);
    datos(await h(dueno, 'pago_personal_descartar', { id: datos(x.cuerpo.ok ? x : y).id }));
  });
});

describe('adelantos_saldar y adelanto_anular con pagos', () => {
  it('saldar es crítica: cierra lo que falta sin descontarlo, conserva el adelanto y no admite uno que está en un pago por pagar', async () => {
    const a = await adelanto(rosa.id, 3_000);
    const b = await adelanto(rosa.id, 2_000);
    const enPago = datos(await preparar({ colaboradorId: rosa.id, ...semanaMas(7), conceptos: [descuento(b.id, 500)] }));
    expect(mensaje(await h(dueno, 'adelantos_saldar', { ids: [a.id, b.id], motivo: 'x' }))).toMatch(/pago por pagar/);
    datos(await h(dueno, 'pago_personal_pagar', { id: enPago.id }));
    const args = { ids: [a.id, b.id], motivo: 'Lo devolvió en efectivo' };
    const pide = await h(dueno, 'adelantos_saldar', args);
    expect(pide.cuerpo.requiereConfirmacion.resumen).toMatch(/2 adelanto\(s\): S\/ 45\.00/);
    expect(datos(await confirmarCritica(dueno, 'adelantos_saldar', args))).toEqual({ saldados: 2, totalCentimos: 4_500 });
    expect(await verAdelanto(b.id)).toMatchObject({ situacion: 'saldado', saldoCentimos: 0, descontadoCentimos: 500, montoCentimos: 2_000, motivoSaldado: 'Lo devolvió en efectivo', estado: 'registrado' });
    expect(codigo(await confirmarCritica(dueno, 'adelantos_saldar', args))).toBe('conflicto');
    expect(codigo(await h(dueno, 'adelantos_saldar', { ids: [randomUUID()], motivo: 'x' }))).toBe('no_encontrado');
    expect(codigo(await h(dueno, 'adelantos_saldar', { ids: [], motivo: 'x' }))).toBe('argumentos_invalidos');
    expect(codigo(await h(ajeno, 'adelantos_saldar', { ids: [a.id], motivo: 'x' }))).toBe('no_encontrado');
    expect(codigo(await h(miembro, 'adelantos_saldar', { ids: [a.id], motivo: 'x' }))).toBe('sin_permiso');
    expect((await filaDe(rosa.id)).adelantos.map((d: any) => d.adelantoId)).not.toContain(a.id);
  });

  it('anular un adelanto: se rechaza si ya se descontó en un pago pagado; si estaba en uno por pagar, ese pago se rehace sin él', async () => {
    const a = await adelanto(rosa.id, 6_000);
    const b = await adelanto(rosa.id, 1_000);
    const pendiente = datos(await preparar({ colaboradorId: rosa.id, ...semanaMas(8), conceptos: [descuento(a.id, 6_000), descuento(b.id, 1_000), { clase: 'bono', montoCentimos: 2_000 }] }));
    expect(pendiente.aPagarCentimos).toBe(30_000);
    expect(datos(await confirmarCritica(dueno, 'adelanto_anular', { id: a.id, motivo: 'Se registró dos veces' })).estado).toBe('anulado');
    expect(datos(await h(dueno, 'pago_personal_ver', { id: pendiente.id }))).toMatchObject({ estado: 'anulado', codigo: null });
    const s8 = semanaMas(8);
    const rehecho = datos(await h(dueno, 'pagos_personal_listar', { colaboradorId: rosa.id, estado: 'por_pagar', desde: s8.hasta, hasta: s8.hasta })).items;
    expect(rehecho).toHaveLength(1);
    expect(rehecho[0]).toMatchObject({ reemplazaA: pendiente.id, baseCentimos: 35_000, extrasCentimos: 2_000, descuentosCentimos: 1_000, aPagarCentimos: 36_000 });
    expect(rehecho[0].conceptos.map((c: any) => [c.clase, c.adelantoId])).toEqual([['bono', null], ['adelanto', b.id]]);
    datos(await h(dueno, 'pago_personal_pagar', { id: rehecho[0].id }));
    const r = await confirmarCritica(dueno, 'adelanto_anular', { id: b.id, motivo: 'x' });
    expect(codigo(r)).toBe('conflicto');
    expect(mensaje(r)).toMatch(/PP-\d{4}-\d{4}/);
    expect((await verAdelanto(b.id)).estado).toBe('registrado');
    // Anulado el pago, el adelanto ya se puede anular.
    datos(await confirmarCritica(dueno, 'pago_personal_anular', { id: rehecho[0].id, motivo: 'Se pagó de más' }));
    expect(datos(await confirmarCritica(dueno, 'adelanto_anular', { id: b.id, motivo: 'x' })).estado).toBe('anulado');
  });

  it('al pagar se vuelve a comprobar: un adelanto cerrado después de preparar detiene el pago', async () => {
    const a = await adelanto(luis.id, 1_500);
    const p = datos(await preparar({ colaboradorId: luis.id, ...semanaMas(9), conceptos: [descuento(a.id, 1_500)] }));
    // Solo por SQL se puede llegar a este estado (la herramienta lo impide): la base no debe dejar pagar igual.
    await comoEmpresa(appPool, empresaA, (c) => c.query(`update personal.adelantos set saldado_en = now(), saldado_por = 'prueba', motivo_saldado = 'por fuera' where id = $1`, [a.id]), { confirmar: true });
    expect(mensaje(await h(dueno, 'pago_personal_pagar', { id: p.id }))).toMatch(/ya se dio por cerrado.*Prepara el pago de nuevo/);
    expect(datos(await h(dueno, 'pago_personal_ver', { id: p.id })).estado).toBe('pendiente');
  });
});
