import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { abrirPool } from '../../../pruebas/base-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirSesion, activarModulo, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { periodoPorPagar, periodoQueContiene, sumarDias, type Periodo } from '../domain/periodo-de-pago.js';
import { codigo, confirmarCritica, crearColaborador, datos, eventosDe, hoyDe, mensaje } from './pruebas-de-personal.js';

// Pagos al personal por HTTP real, parte 4: qué período toca cuando la historia no es lineal. Un pago anulado que no era
// el último vuelve a tocar; al cambiar cada cuánto se paga, el período incompleto no propone el sueldo entero; y no se
// archiva a quien tiene un pago por pagar.

let app: AppDePruebas;
let appPool: pg.Pool;
let dueno: Sesion;
let empresaA: string;
let hoy: string;
let semana: Periodo;

const h = (s: Sesion, nombre: string, args: Record<string, unknown> = {}) => s.herramienta(nombre, args);
const pantalla = async (fecha?: string) => datos(await h(dueno, 'pagos_personal_periodo', fecha ? { fecha } : {}));
const filaDe = async (id: string, fecha?: string) => (await pantalla(fecha)).filas.find((f: any) => f.colaboradorId === id);
const semanaMas = (n: number): Periodo => ({ desde: sumarDias(semana.desde, 7 * n), hasta: sumarDias(semana.hasta, 7 * n) });
const preparar = (colaboradorId: string, periodo: Periodo, baseCentimos: number) => h(dueno, 'pago_personal_preparar', { colaboradorId, desde: periodo.desde, hasta: periodo.hasta, baseCentimos, conceptos: [] });
const pagar = async (colaboradorId: string, periodo: Periodo, baseCentimos: number): Promise<any> => {
  const p = datos(await preparar(colaboradorId, periodo, baseCentimos));
  return datos(await h(dueno, 'pago_personal_pagar', { id: p.id }));
};
const pagados = async () => (await eventosDe(appPool, empresaA, 'pago_personal.pagado')).length;

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  dueno = await abrirSesion(app, 'Dueña');
  empresaA = await crearEmpresa(dueno, 'Empresa A de períodos de pago');
  await activarModulo(empresaA, 'personal');
  hoy = await hoyDe(dueno);
  semana = periodoQueContiene('semanal', hoy);
});
afterAll(async () => {
  await app.cerrar();
  await appPool.end();
});

describe('un pago anulado que no era el último', () => {
  let luis: { id: string };
  let pagos: any[];

  it('pagadas tres semanas seguidas, toca la cuarta', async () => {
    luis = await crearColaborador(dueno, 'Luis Quispe');
    datos(await h(dueno, 'acuerdo_pago_fijar', { colaboradorId: luis.id, periodo: 'semanal', montoCentimos: 40_000 }));
    pagos = [];
    for (const n of [0, 1, 2]) pagos.push(await pagar(luis.id, semanaMas(n), 40_000));
    expect(await filaDe(luis.id)).toMatchObject({ situacion: 'pagado' });
    expect(await filaDe(luis.id, semanaMas(3).desde)).toMatchObject({ situacion: 'por_pagar', periodo: semanaMas(3), periodoRecortado: false, propuesta: { baseCentimos: 40_000 } });
  });

  it('anulada la del medio, esa semana vuelve a ofrecerse (entera) en vez de quedar olvidada', async () => {
    datos(await confirmarCritica(dueno, 'pago_personal_anular', { id: pagos[1].id, motivo: 'Se pagó dos veces' }));
    expect(await filaDe(luis.id, semanaMas(3).desde)).toMatchObject({ situacion: 'atrasado', periodo: semanaMas(1), periodoRecortado: false, propuesta: { baseCentimos: 40_000, aPagarCentimos: 40_000 } });
    // En su propia semana también: toca esa, no la que sigue a la última pagada.
    expect(await filaDe(luis.id, semanaMas(1).desde)).toMatchObject({ situacion: 'por_pagar', periodo: semanaMas(1) });
    // Vuelta a pagar, la cuenta sigue donde iba.
    await pagar(luis.id, semanaMas(1), 40_000);
    expect(await filaDe(luis.id, semanaMas(3).desde)).toMatchObject({ situacion: 'por_pagar', periodo: semanaMas(3), periodoRecortado: false });
  });

  it('anulada la primera, vuelve a tocar hoy mismo', async () => {
    datos(await confirmarCritica(dueno, 'pago_personal_anular', { id: pagos[0].id, motivo: 'Monto equivocado' }));
    const fila = await filaDe(luis.id);
    expect(fila).toMatchObject({ periodo: semana, periodoRecortado: false, propuesta: { baseCentimos: 40_000 } });
    expect(['por_pagar', 'atrasado']).toContain(fila.situacion);
    await pagar(luis.id, semana, 40_000);
    expect(await filaDe(luis.id)).toMatchObject({ situacion: 'pagado' });
  });
});

describe('al cambiar cada cuánto se le paga', () => {
  let eva: { id: string };
  let ana: { id: string };
  let escenario: { pagadoHasta: string; tipo: 'semanal' | 'quincenal' | 'mensual'; periodo: Periodo };

  /** Un cambio de frecuencia que hoy deja un período incompleto (cuál depende del día en que corra la prueba). */
  const elegirEscenario = (): typeof escenario => {
    for (const pagadoHasta of [sumarDias(hoy, -1), hoy]) {
      for (const tipo of ['mensual', 'semanal', 'quincenal'] as const) {
        const r = periodoPorPagar({ tipo, hoy, controlDesde: hoy, ultimoPagadoHasta: pagadoHasta });
        if (r.recortado && !r.alDia) return { pagadoHasta, tipo, periodo: r.periodo };
      }
    }
    throw new Error('No hay un cambio de frecuencia que deje hoy un período incompleto.');
  };

  it('el período incompleto se marca y no propone el sueldo entero ni lo suma a lo por pagar', async () => {
    eva = await crearColaborador(dueno, 'Eva Flores');
    ana = await crearColaborador(dueno, 'Ana Torres');
    escenario = elegirEscenario();
    datos(await h(dueno, 'acuerdo_pago_fijar', { colaboradorId: eva.id, periodo: escenario.tipo === 'mensual' ? 'semanal' : 'mensual', montoCentimos: 30_000 }));
    datos(await h(dueno, 'acuerdo_pago_fijar', { colaboradorId: ana.id, periodo: 'semanal', montoCentimos: 25_000 }));
    await pagar(eva.id, { desde: sumarDias(hoy, -3), hasta: escenario.pagadoHasta }, 30_000);
    datos(await h(dueno, 'acuerdo_pago_fijar', { colaboradorId: eva.id, periodo: escenario.tipo, montoCentimos: 120_000, porFaltaCentimos: 5_000 }));
    // Una falta de hoy: con el período entero se sugeriría su descuento; con uno incompleto, no.
    datos(await h(dueno, 'asistencia_marcar', { colaboradorId: eva.id, estado: 'falta' }));

    const fila = await filaDe(eva.id);
    expect(fila).toMatchObject({ situacion: 'por_pagar', periodo: escenario.periodo, periodoRecortado: true, propuesta: null, pago: null, faltaSugerida: null, acuerdo: { montoCentimos: 120_000, periodo: escenario.tipo } });
    expect(JSON.stringify(fila.adelantos)).not.toContain('120000');
    // Cuenta a las dos personas, pero solo el monto de quien tiene la cuenta hecha.
    const p = await pantalla();
    const porPagar = p.filas.filter((f: any) => f.situacion === 'por_pagar' || f.situacion === 'atrasado');
    expect(porPagar.map((f: any) => f.colaboradorNombre).sort()).toEqual(['Ana Torres', 'Eva Flores']);
    expect(p.porPagar).toEqual({ personas: 2, totalCentimos: 25_000 });
    expect(await filaDe(ana.id)).toMatchObject({ periodoRecortado: false, propuesta: { baseCentimos: 25_000 } });
  });

  it('«pagar a varios» la rechaza en el servidor, sola o junto a otra persona, y no paga a nadie', async () => {
    const antes = await pagados();
    for (const colaboradorIds of [[eva.id], [ana.id, eva.id]]) {
      const r = await confirmarCritica(dueno, 'pagos_personal_pagar_varios', { colaboradorIds });
      expect(codigo(r)).toBe('conflicto');
      expect(mensaje(r)).toMatch(/A Eva Flores le toca un período incompleto .*escribe cuánto le toca y págale por separado/);
    }
    expect(await pagados()).toBe(antes);
    expect(await filaDe(ana.id)).toMatchObject({ situacion: 'por_pagar', pago: null });
  });

  it('escrito el monto, deja de faltar: ya se puede pagar, también en bloque', async () => {
    const preparado = datos(await preparar(eva.id, escenario.periodo, 12_000));
    expect(await filaDe(eva.id)).toMatchObject({ periodoRecortado: false, pago: { id: preparado.id, aPagarCentimos: 12_000 } });
    expect((await pantalla()).porPagar).toEqual({ personas: 2, totalCentimos: 37_000 });
    const r = datos(await confirmarCritica(dueno, 'pagos_personal_pagar_varios', { colaboradorIds: [ana.id, eva.id] }));
    expect(r).toMatchObject({ totalCentimos: 37_000 });
    expect(await filaDe(eva.id)).toMatchObject({ situacion: 'pagado', pago: { id: preparado.id, aPagarCentimos: 12_000, estado: 'pagado' } });
    // El período siguiente ya es uno entero de la nueva frecuencia: vuelve a proponerse su acuerdo.
    const siguiente = sumarDias(escenario.periodo.hasta, 1);
    expect(await filaDe(eva.id, siguiente)).toMatchObject({ periodo: periodoQueContiene(escenario.tipo, siguiente), periodoRecortado: false, propuesta: { baseCentimos: 120_000 } });
  });
});

describe('archivar a quien tiene un pago por pagar', () => {
  it('se rechaza hasta que el pago se pague o se descarte', async () => {
    const beto = await crearColaborador(dueno, 'Beto Rojas');
    datos(await h(dueno, 'acuerdo_pago_fijar', { colaboradorId: beto.id, periodo: 'semanal', montoCentimos: 20_000 }));
    const pendiente = datos(await preparar(beto.id, semana, 20_000));
    const r = await h(dueno, 'colaborador_archivar', { id: beto.id });
    expect(codigo(r)).toBe('conflicto');
    expect(mensaje(r)).toMatch(/Tiene un pago por pagar: págalo o descártalo en Pagos antes de archivarlo/);
    expect(await filaDe(beto.id)).toMatchObject({ situacion: expect.stringMatching(/por_pagar|atrasado/), pago: { id: pendiente.id } });
    datos(await h(dueno, 'pago_personal_descartar', { id: pendiente.id }));
    datos(await h(dueno, 'colaborador_archivar', { id: beto.id }));
    expect(await filaDe(beto.id)).toBeUndefined();
    // Con un pago suelto por pagar tampoco se archiva.
    const caro = await crearColaborador(dueno, 'Caro Paz');
    datos(await h(dueno, 'pago_personal_preparar', { colaboradorId: caro.id, desde: hoy, hasta: hoy, baseCentimos: 5_000, conceptos: [], tipo: 'suelto', nota: 'Lo último antes de irse' }));
    expect(mensaje(await h(dueno, 'colaborador_archivar', { id: caro.id }))).toMatch(/Tiene un pago por pagar/);
  });
});
