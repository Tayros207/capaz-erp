import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { abrirPool, comoEmpresa } from '../../../pruebas/base-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirSesion, activarModulo, agregarMiembro, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { periodoQueContiene, sumarDias } from '../domain/periodo-de-pago.js';
import { auditoriaDe, codigo, confirmarCritica, crearColaborador, datos, eventosDe, hoyDe, mensaje } from './pruebas-de-personal.js';

// Pagos al personal por HTTP real, parte 1: quién entra, «cómo se le paga», la pantalla de pagar y el ciclo de un pago
// (preparar, pagar, descartar, corregir, anular). La empresa A es solo de esta prueba: sus correlativos arrancan en 1.

let app: AppDePruebas;
let appPool: pg.Pool;
let dueno: Sesion; // owner de A
let admin: Sesion; // admin de A
let miembro: Sesion; // member de A: completo, todos
let lector: Sesion; // member de A: lectura
let ajeno: Sesion; // owner de B
let empresaA: string;
let rosa: { id: string };
let luis: { id: string };
let hoy: string;
let anio: number;
let semana: { desde: string; hasta: string };

const h = (s: Sesion, nombre: string, args: Record<string, unknown> = {}, clave?: string) => s.herramienta(nombre, args, clave ? { clave } : {});
const preparar = (s: Sesion, args: Record<string, unknown>) => h(s, 'pago_personal_preparar', { conceptos: [], ...args });
const pantalla = async (s: Sesion = dueno) => datos(await h(s, 'pagos_personal_periodo'));
const filaDe = async (id: string) => (await pantalla()).filas.find((f: any) => f.colaboradorId === id);
/** La semana n después de la de hoy (los pagos de prueba no se pisan entre sí). */
const semanaMas = (n: number) => ({ desde: sumarDias(semana.desde, 7 * n), hasta: sumarDias(semana.hasta, 7 * n) });

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  [dueno, admin, miembro, lector, ajeno] = await Promise.all(['Dueña', 'Administradora', 'Miembro', 'Lectora', 'Ajena'].map((n) => abrirSesion(app, n)));
  empresaA = await crearEmpresa(dueno, 'Empresa A de pagos');
  const empresaB = await crearEmpresa(ajeno, 'Empresa B de pagos');
  await Promise.all([activarModulo(empresaA, 'personal'), activarModulo(empresaB, 'personal')]);
  await agregarMiembro(app, empresaA, admin, { modulo: 'personal', nivel: 'completo', alcance: 'todos' });
  await agregarMiembro(app, empresaA, miembro, { modulo: 'personal', nivel: 'completo', alcance: 'todos' });
  await agregarMiembro(app, empresaA, lector, { modulo: 'personal', nivel: 'lectura', alcance: 'todos' });
  const auth = abrirPool('auth');
  await auth.query(`update auth.member set role = 'admin' where organization_id = $1 and user_id = $2`, [empresaA, admin.usuarioId]);
  await auth.end();
  rosa = await crearColaborador(dueno, 'Rosa Mamani Secreta', { documentoTipo: 'dni', documentoNumero: '45871236', cargo: 'Prensista' });
  luis = await crearColaborador(dueno, 'Luis Quispe');
  hoy = await hoyDe(dueno);
  anio = Number(hoy.slice(0, 4));
  semana = periodoQueContiene('semanal', hoy);
});
afterAll(async () => {
  await app.cerrar();
  await appPool.end();
});

describe('quién entra a Pagos', () => {
  it('solo dueño y administradores: un member con acceso completo o de lectura no ve ni toca nada', async () => {
    const llamadas: [string, Record<string, unknown>][] = [
      ['pagos_personal_periodo', {}],
      ['pagos_personal_listar', {}],
      ['pago_personal_ver', { id: randomUUID() }],
      ['acuerdo_pago_ver', { colaboradorId: rosa.id }],
      ['adelantos_anteriores_ver', {}],
      ['acuerdo_pago_fijar', { colaboradorId: rosa.id, periodo: 'semanal', montoCentimos: 35_000 }],
      ['pago_personal_preparar', { colaboradorId: rosa.id, desde: semana.desde, hasta: semana.hasta, baseCentimos: 35_000, conceptos: [] }],
      ['pago_personal_pagar', { id: randomUUID() }],
      ['pago_personal_descartar', { id: randomUUID() }],
      ['pago_personal_anular', { id: randomUUID(), motivo: 'x' }],
      ['adelantos_saldar', { ids: [randomUUID()], motivo: 'x' }],
      ['adelantos_anteriores_confirmar', { seDeben: [] }],
    ];
    for (const [nombre, args] of llamadas) {
      for (const s of [miembro, lector]) {
        const r = await h(s, nombre, args);
        expect(r.cuerpo?.ok, `${nombre} como ${s === miembro ? 'miembro' : 'lector'}`).toBe(false);
        expect(['sin_permiso', 'modulo_solo_lectura'], nombre).toContain(codigo(r));
      }
    }
    expect(mensaje(await h(miembro, 'pagos_personal_periodo'))).toMatch(/dueño y los administradores/);
    expect((await pantalla(admin)).filas.length).toBe(2);
  });
});

describe('acuerdo_pago_fijar y acuerdo_pago_ver', () => {
  it('fija cuánto gana y cada cuánto; cambiarlo cierra el anterior y lo deja en el historial', async () => {
    const primero = datos(await h(dueno, 'acuerdo_pago_fijar', { colaboradorId: rosa.id, periodo: 'mensual', montoCentimos: 150_000, medioHabitual: 'transferencia' }));
    expect(primero).toMatchObject({ colaboradorId: rosa.id, periodo: 'mensual', montoCentimos: 150_000, medioHabitual: 'transferencia', vigenteDesde: hoy, vigente: true });
    const segundo = datos(await h(admin, 'acuerdo_pago_fijar', { colaboradorId: rosa.id, periodo: 'semanal', montoCentimos: 35_000 }));
    expect(segundo).toMatchObject({ periodo: 'semanal', montoCentimos: 35_000, medioHabitual: 'efectivo', vigente: true });
    const r = datos(await h(dueno, 'acuerdo_pago_ver', { colaboradorId: rosa.id }));
    expect(r.vigente.id).toBe(segundo.id);
    expect(r.anteriores.map((a: any) => [a.id, a.vigente])).toEqual([[primero.id, false]]);
    expect(datos(await h(dueno, 'acuerdo_pago_ver', { colaboradorId: luis.id }))).toEqual({ vigente: null, anteriores: [] });
  });

  it('valida el monto y el período; no deja lo que gana en la auditoría; otra empresa no lo ve', async () => {
    for (const args of [{ montoCentimos: 0 }, { montoCentimos: -1 }, { montoCentimos: 10.5 }, { periodo: 'diario' }]) {
      expect(codigo(await h(dueno, 'acuerdo_pago_fijar', { colaboradorId: rosa.id, periodo: 'semanal', montoCentimos: 35_000, ...args })), JSON.stringify(args)).toBe('argumentos_invalidos');
    }
    expect(codigo(await h(dueno, 'acuerdo_pago_fijar', { colaboradorId: randomUUID(), periodo: 'semanal', montoCentimos: 1 }))).toBe('no_encontrado');
    expect(codigo(await h(ajeno, 'acuerdo_pago_ver', { colaboradorId: rosa.id }))).toBe('no_encontrado');
    expect(codigo(await h(ajeno, 'acuerdo_pago_fijar', { colaboradorId: rosa.id, periodo: 'semanal', montoCentimos: 1 }))).toBe('no_encontrado');
    const auditoria = JSON.stringify((await auditoriaDe(appPool, empresaA)).filter((a) => String(a.herramienta ?? '').startsWith('acuerdo_')));
    expect(auditoria).toContain('acuerdo_pago_fijar');
    for (const secreto of ['150000', '35000', 'Rosa']) expect(auditoria).not.toContain(secreto);
  });
});

describe('pagos_personal_periodo', () => {
  it('propone el período que toca a quien tiene acuerdo, marca a quien no y suma lo que falta pagar', async () => {
    datos(await h(dueno, 'asistencia_marcar', { colaboradorId: rosa.id, estado: 'presente', entrada: true }));
    const p = await pantalla();
    expect(p).toMatchObject({ hoy, adelantosAnteriores: 0, porPagar: { personas: 1, totalCentimos: 35_000 } });
    expect(p.filas.map((f: any) => [f.colaboradorNombre, f.situacion])).toEqual([['Rosa Mamani Secreta', 'por_pagar'], ['Luis Quispe', 'sin_acuerdo']]);
    expect(p.filas[0]).toMatchObject({ cargo: 'Prensista', periodo: semana, pago: null, propuesta: { baseCentimos: 35_000, descuentos: [], aPagarCentimos: 35_000 }, adelantos: [], asistencia: { presentes: 1, faltas: 0 } });
    expect(p.filas[0].acuerdo).toMatchObject({ periodo: 'semanal', montoCentimos: 35_000 });
    expect(p.filas[1]).toMatchObject({ acuerdo: null, periodo: null, propuesta: null, pago: null, asistencia: null });
    expect((await datos(await h(ajeno, 'pagos_personal_periodo'))).filas).toEqual([]);
  });
});

describe('preparar y pagar', () => {
  let pagoId: string;
  let adelantoId: string;

  it('preparar deja el pago por pagar, sin código ni evento, con su cuenta hecha', async () => {
    adelantoId = datos(await h(dueno, 'adelanto_registrar', { colaboradorId: rosa.id, montoCentimos: 10_000, medioDePago: 'yape' })).id;
    expect((await filaDe(rosa.id)).propuesta).toMatchObject({ aPagarCentimos: 25_000, descuentos: [{ adelantoId, saldoCentimos: 10_000, montoCentimos: 10_000, cuotaCentimos: null }] });
    const r = datos(await preparar(dueno, {
      colaboradorId: rosa.id, ...semana, baseCentimos: 35_000, nota: ' Semana corta ',
      conceptos: [{ clase: 'adelanto', adelantoId, montoCentimos: 6_000 }, { clase: 'bono', montoCentimos: 5_000, descripcion: ' Feria ' }, { clase: 'falta', montoCentimos: 1_000 }],
    }));
    pagoId = r.id;
    expect(r).toMatchObject({
      codigo: null, estado: 'pendiente', colaboradorId: rosa.id, colaboradorNombre: 'Rosa Mamani Secreta', colaboradorDocumento: 'DNI 45871236', periodoDesde: semana.desde, periodoHasta: semana.hasta,
      baseCentimos: 35_000, extrasCentimos: 5_000, descuentosCentimos: 7_000, aPagarCentimos: 33_000, pagadoEl: null, medioDePago: null, nota: 'Semana corta', reemplazaA: null, creadoPor: dueno.usuarioId,
    });
    expect(r.conceptos.map((c: any) => [c.tipo, c.clase, c.montoCentimos, c.descripcion])).toEqual([['extra', 'bono', 5_000, 'Feria'], ['descuento', 'adelanto', 6_000, null], ['descuento', 'falta', 1_000, null]]);
    expect(r.conceptos[1]).toMatchObject({ adelantoId, adelantoSaldoCentimos: 4_000 });
    expect(r.conceptos[1].adelantoCodigo).toMatch(/^ADE-/);
    expect(await eventosDe(appPool, empresaA, 'pago_personal.pagado')).toEqual([]);
    const fila = await filaDe(rosa.id);
    expect(fila).toMatchObject({ situacion: 'por_pagar', propuesta: null, pago: { id: pagoId, aPagarCentimos: 33_000 } });
    expect((await pantalla()).porPagar).toEqual({ personas: 1, totalCentimos: 33_000 });
  });

  it('rechaza: período que se pisa, descuentos de más, adelanto ajeno o con menos saldo, fechas al revés, colaborador archivado', async () => {
    const base = { colaboradorId: rosa.id, ...semanaMas(1), baseCentimos: 35_000 };
    expect(mensaje(await preparar(dueno, { ...base, desde: semana.hasta, hasta: sumarDias(semana.hasta, 3) }))).toMatch(/Ya hay un pago de esa persona/);
    expect(codigo(await preparar(dueno, { ...base, conceptos: [{ clase: 'otro_descuento', montoCentimos: 35_001 }] }))).toBe('argumentos_invalidos');
    expect(mensaje(await preparar(dueno, { ...base, conceptos: [{ clase: 'adelanto', adelantoId, montoCentimos: 4_001 }] }))).toMatch(/solo le quedan S\/ 40\.00/);
    expect(codigo(await preparar(dueno, { ...base, conceptos: [{ clase: 'adelanto', montoCentimos: 100 }] }))).toBe('argumentos_invalidos');
    expect(codigo(await preparar(dueno, { ...base, conceptos: [{ clase: 'bono', adelantoId, montoCentimos: 100 }] }))).toBe('argumentos_invalidos');
    expect(codigo(await preparar(dueno, { ...base, desde: base.hasta, hasta: base.desde }))).toBe('argumentos_invalidos');
    datos(await h(dueno, 'acuerdo_pago_fijar', { colaboradorId: luis.id, periodo: 'quincenal', montoCentimos: 70_000 }));
    expect(mensaje(await preparar(dueno, { ...base, colaboradorId: luis.id, conceptos: [{ clase: 'adelanto', adelantoId, montoCentimos: 100 }] }))).toMatch(/de otra persona/);
    expect(codigo(await preparar(dueno, { ...base, colaboradorId: randomUUID() }))).toBe('no_encontrado');
    expect(codigo(await preparar(ajeno, base))).toBe('no_encontrado');
    const retirado = await crearColaborador(dueno, 'Retirado');
    datos(await h(dueno, 'colaborador_archivar', { id: retirado.id }));
    expect(mensaje(await preparar(dueno, { ...base, colaboradorId: retirado.id }))).toMatch(/archivado/);
  });

  it('pagar le da código, fecha de pago, medio y operación; emite el evento sin la persona y audita sin montos', async () => {
    expect(codigo(await h(dueno, 'pago_personal_pagar', { id: pagoId, fecha: sumarDias(hoy, 1) }))).toBe('argumentos_invalidos');
    const clave = `pago-${randomUUID()}`;
    const args = { id: pagoId, medioDePago: 'yape', numeroDeOperacion: ' 00123456 ' };
    const r = datos(await h(admin, 'pago_personal_pagar', args, clave));
    expect(r).toMatchObject({ id: pagoId, codigo: `PP-${anio}-0001`, estado: 'pagado', pagadoEl: hoy, medioDePago: 'yape', numeroDeOperacion: '00123456', pagadoPor: admin.usuarioId, aPagarCentimos: 33_000 });
    expect(r.pagadoEn).not.toBeNull();
    // La misma clave no paga dos veces; sin clave, ya está pagado.
    expect(datos(await h(admin, 'pago_personal_pagar', args, clave)).codigo).toBe(`PP-${anio}-0001`);
    expect(mensaje(await h(dueno, 'pago_personal_pagar', { id: pagoId }))).toMatch(/ya está pagado/i);
    const eventos = await eventosDe(appPool, empresaA, 'pago_personal.pagado');
    expect(eventos).toEqual([{ tipo: 'pago_personal.pagado', carga: { pagoId, codigo: `PP-${anio}-0001`, montoCentimos: 33_000, fecha: hoy, medioDePago: 'yape' } }]);
    const auditoria = JSON.stringify((await auditoriaDe(appPool, empresaA)).filter((a) => String(a.herramienta ?? '').startsWith('pago_personal_')));
    expect(auditoria).toContain(`PP-${anio}-0001`);
    for (const secreto of ['Rosa', 'Mamani', '45871236', '33000', '35000', 'Semana corta', 'Feria']) expect(auditoria).not.toContain(secreto);
    expect(await filaDe(rosa.id)).toMatchObject({ situacion: 'pagado', propuesta: null, pago: { id: pagoId, codigo: `PP-${anio}-0001` } });
    expect((await pantalla()).porPagar.personas).toBe(1); // queda Luis, que ya tiene acuerdo
    expect(datos(await h(dueno, 'pago_personal_ver', { id: pagoId })).conceptos).toHaveLength(3);
    expect(codigo(await h(ajeno, 'pago_personal_ver', { id: pagoId }))).toBe('no_encontrado');
    expect(codigo(await h(ajeno, 'pago_personal_pagar', { id: pagoId }))).toBe('no_encontrado');
  });

  it('dos «marcar pagado» a la vez sobre el mismo pago: uno paga y el otro se rechaza, sin gastar dos números', async () => {
    const p = datos(await preparar(dueno, { colaboradorId: rosa.id, ...semanaMas(1), baseCentimos: 35_000 }));
    const [a, b] = await Promise.all([h(dueno, 'pago_personal_pagar', { id: p.id }), h(admin, 'pago_personal_pagar', { id: p.id })]);
    expect([a, b].filter((r) => r.cuerpo.ok)).toHaveLength(1);
    expect(codigo(a.cuerpo.ok ? b : a)).toBe('conflicto');
    expect(datos(a.cuerpo.ok ? a : b).codigo).toBe(`PP-${anio}-0002`);
    const otro = datos(await preparar(dueno, { colaboradorId: rosa.id, ...semanaMas(2), baseCentimos: 0 }));
    expect(datos(await h(dueno, 'pago_personal_pagar', { id: otro.id })).codigo).toBe(`PP-${anio}-0003`);
  });
});

describe('descartar, corregir y anular', () => {
  it('descartar quita un pago por pagar sin gastar número; uno pagado no se descarta', async () => {
    const p = datos(await preparar(dueno, { colaboradorId: rosa.id, ...semanaMas(3), baseCentimos: 35_000 }));
    const r = datos(await h(dueno, 'pago_personal_descartar', { id: p.id }));
    expect(r).toMatchObject({ id: p.id, estado: 'anulado', codigo: null, motivoAnulacion: 'Descartado antes de pagar', anuladoPor: dueno.usuarioId });
    expect(codigo(await h(dueno, 'pago_personal_descartar', { id: p.id }))).toBe('conflicto');
    expect(codigo(await h(dueno, 'pago_personal_pagar', { id: p.id }))).toBe('conflicto');
    const pagado = datos(await h(dueno, 'pagos_personal_listar', { colaboradorId: rosa.id })).items[0];
    expect(mensaje(await h(dueno, 'pago_personal_descartar', { id: pagado.id }))).toMatch(/anul/);
    // El período quedó libre y el siguiente pago toma el número que sigue, sin hueco.
    const otra = datos(await preparar(dueno, { colaboradorId: rosa.id, ...semanaMas(3), baseCentimos: 35_000 }));
    expect(datos(await h(dueno, 'pago_personal_pagar', { id: otra.id })).codigo).toBe(`PP-${anio}-0004`);
  });

  it('corregir un pago por pagar lo reemplaza por otro enlazado; uno ya pagado hay que anularlo antes', async () => {
    const v1 = datos(await preparar(dueno, { colaboradorId: rosa.id, ...semanaMas(4), baseCentimos: 35_000 }));
    const v2 = datos(await preparar(dueno, { colaboradorId: rosa.id, ...semanaMas(4), baseCentimos: 30_000, reemplazaA: v1.id }));
    expect(v2).toMatchObject({ estado: 'pendiente', baseCentimos: 30_000, reemplazaA: v1.id });
    expect(datos(await h(dueno, 'pago_personal_ver', { id: v1.id }))).toMatchObject({ estado: 'anulado', motivoAnulacion: 'Reemplazado por una versión corregida' });
    const pagado = datos(await h(dueno, 'pago_personal_pagar', { id: v2.id }));
    expect(mensaje(await preparar(dueno, { colaboradorId: rosa.id, ...semanaMas(4), baseCentimos: 1, reemplazaA: pagado.id }))).toMatch(/anúlalo primero/);
    expect(mensaje(await preparar(dueno, { colaboradorId: luis.id, ...semanaMas(4), baseCentimos: 1, reemplazaA: v1.id }))).toMatch(/de otra persona/);
  });

  it('anular es crítica: pide confirmación, conserva el pago con su código y motivo, y emite el evento', async () => {
    const p = datos(await h(dueno, 'pagos_personal_listar', { colaboradorId: rosa.id, limite: 100 })).items.find((i: any) => i.codigo === `PP-${anio}-0001`);
    const args = { id: p.id, motivo: 'El monto estaba mal' };
    const pide = await h(dueno, 'pago_personal_anular', args);
    expect(pide.cuerpo.requiereConfirmacion.resumen).toContain(`PP-${anio}-0001`);
    expect(pide.cuerpo.requiereConfirmacion.resumen).toContain('S/ 330.00');
    expect(datos(await h(dueno, 'pago_personal_ver', { id: p.id })).estado).toBe('pagado');
    const r = datos(await confirmarCritica(dueno, 'pago_personal_anular', args));
    expect(r).toMatchObject({ id: p.id, codigo: `PP-${anio}-0001`, estado: 'anulado', motivoAnulacion: 'El monto estaba mal', anuladoPor: dueno.usuarioId, pagadoEl: hoy, aPagarCentimos: 33_000 });
    expect((await eventosDe(appPool, empresaA, 'pago_personal.anulado')).at(-1)).toEqual({ tipo: 'pago_personal.anulado', carga: { pagoId: p.id, codigo: `PP-${anio}-0001` } });
    expect(JSON.stringify(await auditoriaDe(appPool, empresaA))).not.toContain('estaba mal');
    // El adelanto que descontaba vuelve a deberse entero, y el período vuelve a tocar.
    expect(r.conceptos.find((c: any) => c.clase === 'adelanto').adelantoSaldoCentimos).toBe(10_000);
    expect(codigo(await confirmarCritica(dueno, 'pago_personal_anular', args))).toBe('conflicto');
    const pendiente = datos(await preparar(dueno, { colaboradorId: rosa.id, ...semana, baseCentimos: 35_000 }));
    expect(mensaje(await h(dueno, 'pago_personal_anular', { id: pendiente.id, motivo: 'x' }))).toMatch(/descártalo/i);
    expect(codigo(await h(dueno, 'pago_personal_anular', { id: p.id, motivo: '' }))).toBe('argumentos_invalidos');
    expect(codigo(await h(ajeno, 'pago_personal_anular', { id: pendiente.id, motivo: 'x' }))).toBe('no_encontrado');
  });
});

describe('la base cuida los pagos y el historial los lista', () => {
  it('un pago no se borra, no cambia sus montos y no retrocede de estado aunque se intente por SQL', async () => {
    const lista = datos(await h(dueno, 'pagos_personal_listar', { colaboradorId: rosa.id, estado: 'todos', limite: 100 })).items;
    const pagado = lista.find((i: any) => i.estado === 'pagado');
    const anulado = lista.find((i: any) => i.estado === 'anulado');
    const sql = (texto: string, id: string) => comoEmpresa(appPool, empresaA, (c) => c.query(texto, [id]));
    await expect(sql('delete from personal.pagos where id = $1', pagado.id)).rejects.toThrow();
    await expect(sql('update personal.pagos set a_pagar_centimos = 1 where id = $1', pagado.id)).rejects.toThrow();
    await expect(sql('update personal.pagos set base_centimos = 1, a_pagar_centimos = 1 where id = $1', pagado.id)).rejects.toThrow();
    await expect(sql(`update personal.pagos set estado = 'pendiente', numero = null, anio = null, pagado_el = null, medio_de_pago = null, pagado_por = null, pagado_en = null where id = $1`, pagado.id)).rejects.toThrow();
    await expect(sql(`update personal.pagos set pagado_el = '2020-01-01' where id = $1`, pagado.id)).rejects.toThrow();
    await expect(sql(`update personal.pagos set estado = 'pagado', anulado_en = null, anulado_por = null, motivo_anulacion = null where id = $1`, anulado.id)).rejects.toThrow();
    await expect(sql('update personal.pago_conceptos set monto_centimos = 1 where pago_id = $1', anulado.id)).rejects.toThrow();
    await expect(sql('delete from personal.pago_conceptos where pago_id = $1', anulado.id)).rejects.toThrow();
    await expect(sql('delete from personal.acuerdos_de_pago where colaborador_id = $1', rosa.id)).rejects.toThrow();
    await expect(sql('update personal.acuerdos_de_pago set monto_centimos = 1 where colaborador_id = $1', rosa.id)).rejects.toThrow();
    expect(datos(await h(dueno, 'pago_personal_ver', { id: pagado.id }))).toMatchObject({ estado: 'pagado', aPagarCentimos: pagado.aPagarCentimos });
  });

  it('pagos_personal_listar: por defecto los pagados; filtra por estado, persona y fechas, y pagina', async () => {
    const lista = async (args: object = {}) => datos(await h(dueno, 'pagos_personal_listar', { limite: 100, ...args })).items;
    const pagados = await lista();
    const todos = await lista({ estado: 'todos' });
    expect(pagados.length).toBeGreaterThan(2);
    expect(pagados.every((i: any) => i.estado === 'pagado')).toBe(true);
    expect((await lista({ estado: 'por_pagar' })).every((i: any) => i.estado === 'pendiente')).toBe(true);
    expect((await lista({ estado: 'anulados' })).every((i: any) => i.estado === 'anulado')).toBe(true);
    expect(todos.length).toBe(pagados.length + (await lista({ estado: 'por_pagar' })).length + (await lista({ estado: 'anulados' })).length);
    expect(await lista({ colaboradorId: luis.id, estado: 'todos' })).toEqual([]);
    const s3 = semanaMas(3);
    expect((await lista({ desde: s3.hasta, hasta: s3.hasta })).map((i: any) => i.periodoHasta)).toEqual([s3.hasta]);
    // Del más reciente al más antiguo, por páginas.
    expect(pagados.map((i: any) => i.periodoHasta)).toEqual(pagados.map((i: any) => i.periodoHasta as string).sort((x: string, y: string) => y.localeCompare(x)));
    const p1 = datos(await h(dueno, 'pagos_personal_listar', { limite: 2 }));
    const p2 = datos(await h(dueno, 'pagos_personal_listar', { limite: 2, cursor: p1.siguiente }));
    expect([...p1.items, ...p2.items].map((i: any) => i.id)).toEqual(pagados.slice(0, 4).map((i: any) => i.id));
    expect(codigo(await h(dueno, 'pagos_personal_listar', { cursor: 'basura' }))).toBe('argumentos_invalidos');
    expect(codigo(await h(dueno, 'pagos_personal_listar', { desde: '2026-02-01', hasta: '2026-01-01' }))).toBe('argumentos_invalidos');
    expect(datos(await h(ajeno, 'pagos_personal_listar', { estado: 'todos' })).items).toEqual([]);
  });
});
