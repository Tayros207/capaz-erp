import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { abrirPool, comoEmpresa } from '../../../pruebas/base-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirSesion, activarModulo, agregarMiembro, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { periodoQueContiene, sumarDias } from '../domain/periodo-de-pago.js';
import { auditoriaDe, codigo, confirmarCritica, crearColaborador, datos, eventosDe, hoyDe, mensaje } from './pruebas-de-personal.js';

// Adelantos después de darlos (0056), por HTTP real: cambiar la cuota, pausar y lo que la persona devuelve en dinero.

let app: AppDePruebas;
let appPool: pg.Pool;
let dueno: Sesion;
let miembro: Sesion;
let ajeno: Sesion;
let empresaA: string;
let rosa: { id: string };
let luis: { id: string };
let hoy: string;
let semana: { desde: string; hasta: string };

const h = (s: Sesion, nombre: string, args: Record<string, unknown> = {}) => s.herramienta(nombre, args);
const adelanto = async (colaboradorId: string, montoCentimos: number, extra: Record<string, unknown> = {}) => datos(await h(dueno, 'adelanto_registrar', { colaboradorId, montoCentimos, ...extra }));
const filaDe = async (id: string) => datos(await h(dueno, 'pagos_personal_periodo')).filas.find((f: any) => f.colaboradorId === id);
const verAdelanto = async (id: string) => datos(await h(dueno, 'adelantos_listar', { estado: 'todos', limite: 100 })).items.find((i: any) => i.id === id);
const devolver = (adelantoId: string, montoCentimos: number, extra: Record<string, unknown> = {}) => h(dueno, 'adelanto_devolucion_registrar', { adelantoId, montoCentimos, ...extra });

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  [dueno, miembro, ajeno] = await Promise.all(['Dueña', 'Miembro', 'Ajena'].map((n) => abrirSesion(app, n)));
  empresaA = await crearEmpresa(dueno, 'Empresa A de devoluciones');
  const empresaB = await crearEmpresa(ajeno, 'Empresa B de devoluciones');
  await Promise.all([activarModulo(empresaA, 'personal'), activarModulo(empresaB, 'personal')]);
  await agregarMiembro(app, empresaA, miembro, { modulo: 'personal', nivel: 'completo', alcance: 'todos' });
  rosa = await crearColaborador(dueno, 'Rosa Mamani Reservada');
  luis = await crearColaborador(dueno, 'Luis Quispe');
  for (const c of [rosa, luis]) datos(await h(dueno, 'acuerdo_pago_fijar', { colaboradorId: c.id, periodo: 'semanal', montoCentimos: 35_000 }));
  hoy = await hoyDe(dueno);
  semana = periodoQueContiene('semanal', hoy);
});
afterAll(async () => {
  await app.cerrar();
  await appPool.end();
});

describe('cambiar la cuota y pausar', () => {
  let a: any;

  it('solo dueño y administradores', async () => {
    a = await adelanto(rosa.id, 20_000);
    for (const [nombre, args] of [
      ['adelanto_ajustar', { id: a.id, pausado: true }],
      ['adelanto_devolucion_registrar', { adelantoId: a.id, montoCentimos: 100 }],
      ['adelanto_devoluciones_listar', { adelantoId: a.id }],
    ] as const) expect(codigo(await h(miembro, nombre, args)), nombre).toBe('sin_permiso');
    expect(codigo(await h(ajeno, 'adelanto_ajustar', { id: a.id, pausado: true }))).toBe('no_encontrado');
  });

  it('la cuota nueva manda en la propuesta; quitarla vuelve a descontar todo; no puede pasar del adelanto', async () => {
    expect(a).toMatchObject({ cuotaCentimos: null, pausado: false, devueltoCentimos: 0 });
    expect((await filaDe(rosa.id)).propuesta).toMatchObject({ aPagarCentimos: 15_000, descuentos: [{ adelantoId: a.id, montoCentimos: 20_000 }] });
    expect(datos(await h(dueno, 'adelanto_ajustar', { id: a.id, cuotaCentimos: 5_000 }))).toMatchObject({ id: a.id, cuotaCentimos: 5_000, saldoCentimos: 20_000 });
    expect((await filaDe(rosa.id)).propuesta).toMatchObject({ aPagarCentimos: 30_000, descuentos: [{ adelantoId: a.id, montoCentimos: 5_000, cuotaCentimos: 5_000 }] });
    expect(codigo(await h(dueno, 'adelanto_ajustar', { id: a.id, cuotaCentimos: 20_001 }))).toBe('argumentos_invalidos');
    expect(codigo(await h(dueno, 'adelanto_ajustar', { id: a.id }))).toBe('argumentos_invalidos');
    expect(datos(await h(dueno, 'adelanto_ajustar', { id: a.id, cuotaCentimos: null })).cuotaCentimos).toBeNull();
    expect((await filaDe(rosa.id)).propuesta.descuentos[0].montoCentimos).toBe(20_000);
  });

  it('en pausa no se propone, pero sigue debiéndose y se puede descontar a mano; al reanudar vuelve', async () => {
    expect(datos(await h(dueno, 'adelanto_ajustar', { id: a.id, pausado: true }))).toMatchObject({ pausado: true, saldoCentimos: 20_000, situacion: 'por_descontar' });
    const f = await filaDe(rosa.id);
    expect(f.propuesta).toMatchObject({ aPagarCentimos: 35_000, descuentos: [] });
    expect(f.adelantos).toMatchObject([{ adelantoId: a.id, pausado: true, montoCentimos: 0, saldoCentimos: 20_000 }]);
    const aMano = datos(await h(dueno, 'pago_personal_preparar', { colaboradorId: rosa.id, ...semana, baseCentimos: 35_000, conceptos: [{ clase: 'adelanto', adelantoId: a.id, montoCentimos: 1_000 }] }));
    expect(aMano.aPagarCentimos).toBe(34_000);
    datos(await h(dueno, 'pago_personal_descartar', { id: aMano.id }));
    datos(await h(dueno, 'adelanto_ajustar', { id: a.id, pausado: false }));
    expect((await filaDe(rosa.id)).propuesta.descuentos).toMatchObject([{ adelantoId: a.id, montoCentimos: 20_000, pausado: false }]);
  });

  it('un adelanto anulado o cerrado ya no se ajusta', async () => {
    datos(await confirmarCritica(dueno, 'adelanto_anular', { id: a.id, motivo: 'fin de la prueba' }));
    expect(mensaje(await h(dueno, 'adelanto_ajustar', { id: a.id, pausado: true }))).toMatch(/está anulado/);
    const cerrado = await adelanto(rosa.id, 1_000);
    datos(await confirmarCritica(dueno, 'adelantos_saldar', { ids: [cerrado.id], motivo: 'se perdona' }));
    expect(mensaje(await h(dueno, 'adelanto_ajustar', { id: cerrado.id, cuotaCentimos: 500 }))).toMatch(/ya se dio por cerrado/);
  });
});

describe('devolución en dinero', () => {
  let a: any;
  let devolucion: any;

  it('baja lo que falta por descontar y emite el evento sin la persona', async () => {
    a = await adelanto(luis.id, 10_000);
    const r = datos(await devolver(a.id, 4_000, { medioDePago: 'yape', nota: 'Devolvió una parte' }));
    devolucion = r.devolucion;
    expect(devolucion).toMatchObject({ adelantoId: a.id, adelantoCodigo: a.codigo, montoCentimos: 4_000, fecha: hoy, medioDePago: 'yape', nota: 'Devolvió una parte', anulada: false });
    expect(r.adelanto).toMatchObject({ id: a.id, devueltoCentimos: 4_000, descontadoCentimos: 0, saldoCentimos: 6_000, situacion: 'descontando' });
    const [evento] = await eventosDe(appPool, empresaA, 'adelanto.devuelto');
    expect(evento!.carga).toEqual({ devolucionId: devolucion.id, adelantoId: a.id, codigo: a.codigo, montoCentimos: 4_000, fecha: hoy, medioDePago: 'yape' });
    expect((await filaDe(luis.id)).propuesta).toMatchObject({ aPagarCentimos: 29_000, descuentos: [{ adelantoId: a.id, montoCentimos: 6_000, saldoCentimos: 6_000 }] });
    expect(datos(await h(dueno, 'adelanto_devoluciones_listar', { adelantoId: a.id })).items).toMatchObject([{ id: devolucion.id, montoCentimos: 4_000 }]);
    expect(JSON.stringify((await auditoriaDe(appPool, empresaA)).filter((x) => x.herramienta === 'adelanto_devolucion_registrar'))).not.toMatch(/Luis|Devolvió/);
  });

  it('rechaza: más de lo que falta, fecha futura o anterior al adelanto, monto cero, adelanto ajeno', async () => {
    expect(mensaje(await devolver(a.id, 6_001))).toMatch(/solo le quedan S\/ 60\.00 por descontar/);
    expect(mensaje(await devolver(a.id, 100, { fecha: sumarDias(hoy, 1) }))).toMatch(/no puede ser futura/);
    expect(mensaje(await devolver(a.id, 100, { fecha: sumarDias(hoy, -1) }))).toMatch(/no puede ser anterior al adelanto/);
    expect(codigo(await devolver(a.id, 0))).toBe('argumentos_invalidos');
    expect(codigo(await h(ajeno, 'adelanto_devolucion_registrar', { adelantoId: a.id, montoCentimos: 100 }))).toBe('no_encontrado');
    expect(codigo(await h(ajeno, 'adelanto_devoluciones_listar', { adelantoId: a.id }))).toBe('no_encontrado');
    expect((await verAdelanto(a.id)).saldoCentimos).toBe(6_000);
  });

  it('lo ya puesto en un pago por pagar también cuenta: no se devuelve dos veces el mismo saldo', async () => {
    const p = datos(await h(dueno, 'pago_personal_preparar', { colaboradorId: luis.id, ...semana, baseCentimos: 35_000, conceptos: [{ clase: 'adelanto', adelantoId: a.id, montoCentimos: 6_000 }] }));
    expect(mensaje(await devolver(a.id, 100))).toMatch(/solo le quedan S\/ 0\.00/);
    datos(await h(dueno, 'pago_personal_descartar', { id: p.id }));
  });

  it('de un adelanto anterior sin confirmar no se toca nada: tampoco una devolución', async () => {
    const viejo = await adelanto(rosa.id, 3_000);
    await comoEmpresa(appPool, empresaA, (c) => c.query('update personal.adelantos set anterior_sin_confirmar = true where id = $1', [viejo.id]), { confirmar: true });
    const r = await devolver(viejo.id, 1_000);
    expect(codigo(r)).toBe('conflicto');
    expect(mensaje(r)).toMatch(/primero confirma el paso «Adelantos anteriores»/);
    expect(await verAdelanto(viejo.id)).toMatchObject({ situacion: 'por_confirmar', devueltoCentimos: 0 });
    datos(await confirmarCritica(dueno, 'adelantos_anteriores_confirmar', { seDeben: [] }));
  });

  it('con una devolución anotada el adelanto no se anula; la devolución no se edita ni se borra, ni por SQL', async () => {
    const r = await h(dueno, 'adelanto_anular', { id: a.id, motivo: 'no va' });
    expect(codigo(r)).toBe('conflicto');
    expect(mensaje(r)).toMatch(/tiene una devolución anotada/);
    await expect(comoEmpresa(appPool, empresaA, (c) => c.query('update personal.adelanto_devoluciones set monto_centimos = 1'), { confirmar: true })).rejects.toThrow();
    await expect(comoEmpresa(appPool, empresaA, (c) => c.query('delete from personal.adelanto_devoluciones'), { confirmar: true })).rejects.toThrow();
  });

  it('anular la devolución es crítica: el adelanto vuelve a deber ese monto y queda el motivo', async () => {
    const args = { id: devolucion.id, motivo: 'El monto estaba mal' };
    const pide = await h(dueno, 'adelanto_devolucion_anular', args);
    expect(pide.cuerpo.requiereConfirmacion.resumen).toMatch(/Anularás la devolución de S\/ 40\.00/);
    expect((await verAdelanto(a.id)).saldoCentimos).toBe(6_000);
    const r = datos(await confirmarCritica(dueno, 'adelanto_devolucion_anular', args));
    expect(r.devolucion).toMatchObject({ id: devolucion.id, anulada: true, motivoAnulacion: 'El monto estaba mal' });
    expect(r.adelanto).toMatchObject({ devueltoCentimos: 0, saldoCentimos: 10_000, situacion: 'por_descontar' });
    expect((await eventosDe(appPool, empresaA, 'adelanto.devolucion_anulada')).map((e) => e.carga)).toEqual([{ devolucionId: devolucion.id, codigo: a.codigo }]);
    expect(mensaje(await h(dueno, 'adelanto_devolucion_anular', args))).toMatch(/ya está anulada/);
    expect(datos(await h(dueno, 'adelanto_devoluciones_listar', { adelantoId: a.id })).items).toMatchObject([{ id: devolucion.id, anulada: true }]);
  });

  it('la auditoría de las devoluciones no guarda montos: solo de qué adelanto es y si quedó anulada', async () => {
    const filas = (await auditoriaDe(appPool, empresaA)).filter((x) => String(x.herramienta).startsWith('adelanto_devolucion_') && x.resultado === 'ok');
    expect(filas.map((x) => String(x.herramienta)).sort((x, y) => x.localeCompare(y))).toEqual(['adelanto_devolucion_anular', 'adelanto_devolucion_registrar']);
    expect(filas.map((x) => x.resumen)).toEqual(expect.arrayContaining([{ adelanto: a.codigo, anulada: false }, { adelanto: a.codigo, anulada: true }]));
    expect(JSON.stringify(filas)).not.toMatch(/montoCentimos|monto_centimos|Luis|Devolvió/);
  });

  it('de un adelanto ya cerrado no se anula la devolución: lo devuelto dejaría de contar y la deuda no volvería', async () => {
    const cerrado = await adelanto(luis.id, 8_000);
    const d = datos(await devolver(cerrado.id, 3_000)).devolucion;
    datos(await confirmarCritica(dueno, 'adelantos_saldar', { ids: [cerrado.id], motivo: 'Se le perdona el resto' }));
    const antes = await verAdelanto(cerrado.id);
    const anuladas = (await eventosDe(appPool, empresaA, 'adelanto.devolucion_anulada')).length;
    // Se rechaza ya al pedir la confirmación, y también si alguien llega a confirmar.
    for (const r of [await h(dueno, 'adelanto_devolucion_anular', { id: d.id, motivo: 'No entró el dinero' }), await confirmarCritica(dueno, 'adelanto_devolucion_anular', { id: d.id, motivo: 'No entró el dinero' })]) {
      expect(codigo(r)).toBe('conflicto');
      expect(mensaje(r)).toMatch(/Ese adelanto ya se dio por cerrado: su devolución no se puede anular/);
    }
    expect(await verAdelanto(cerrado.id)).toEqual(antes);
    expect(datos(await h(dueno, 'adelanto_devoluciones_listar', { adelantoId: cerrado.id })).items).toMatchObject([{ id: d.id, anulada: false, montoCentimos: 3_000 }]);
    expect((await eventosDe(appPool, empresaA, 'adelanto.devolucion_anulada')).length).toBe(anuladas);
  });

  it('devuelto todo, queda en cero y ya no se propone en los pagos', async () => {
    const r = datos(await devolver(a.id, 10_000));
    expect(r.adelanto).toMatchObject({ saldoCentimos: 0, devueltoCentimos: 10_000, situacion: 'descontado' });
    const f = await filaDe(luis.id);
    expect(f.adelantos).toEqual([]);
    expect(f.propuesta).toMatchObject({ aPagarCentimos: 35_000, descuentos: [] });
    expect(mensaje(await h(dueno, 'pago_personal_preparar', { colaboradorId: luis.id, ...semana, baseCentimos: 35_000, conceptos: [{ clase: 'adelanto', adelantoId: a.id, montoCentimos: 100 }] }))).toMatch(/solo le quedan S\/ 0\.00/);
  });
});
