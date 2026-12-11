import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { abrirSesion, agregarMiembro, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { codigoDe, datosDe } from './pruebas-de-registro.js';

// Política fiscal por empresa y periodo de declaración de los comprobantes, por HTTP real.

let app: AppDePruebas;
let dueno: Sesion;
let lector: Sesion;
let otraDueña: Sesion;

const POLITICA = { regimen: 'rer', tasaDeRentaMilesimas: 1500, tasaIgvMilesimas: 18_000, mesesParaUsarCredito: 3, reglasDeSerie: [{ prefijo: 'fct', tipo: '00' }] };
const compra = (extra: Record<string, unknown> = {}) => ({ sentido: 'compra', tipo: '12', serie: 'T001', numero: '1', fechaEmision: '2026-10-20', baseCentimos: 1_000, igvCentimos: 180, ...extra });

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  [dueno, lector, otraDueña] = await Promise.all(['Dueño', 'Lector', 'Otra'].map((n) => abrirSesion(app, n)));
  const A = await crearEmpresa(dueno, 'Política');
  await crearEmpresa(otraDueña, 'Otra política');
  await agregarMiembro(app, A, lector, { modulo: 'registro', nivel: 'lectura', alcance: 'todos' });
});
afterAll(async () => {
  await app.cerrar();
});

describe('política fiscal', () => {
  it('sin guardar rigen los valores de partida y lo dice', async () => {
    expect(await datosDe(dueno, 'politica_fiscal_ver')).toMatchObject({ personalizada: false, regimen: 'rmt', tasaDeRentaMilesimas: null, tasaIgvMilesimas: 18_000, mesesParaUsarCredito: 12, reglasDeSerie: [] });
  });

  it('se guarda entera, se lee igual y el prefijo queda en mayúsculas', async () => {
    const guardada = await datosDe(dueno, 'politica_fiscal_guardar', POLITICA);
    expect(guardada).toMatchObject({ ...POLITICA, reglasDeSerie: [{ prefijo: 'FCT', tipo: '00' }], personalizada: true });
    expect(await datosDe(dueno, 'politica_fiscal_ver')).toEqual(guardada);
    // Guardar de nuevo cambia la fila, no agrega otra.
    expect(await datosDe(dueno, 'politica_fiscal_guardar', { ...POLITICA, regimen: 'general' })).toMatchObject({ regimen: 'general', personalizada: true });
  });

  it('rechaza lo que no cuadra', async () => {
    expect(codigoDe(await dueno.herramienta('politica_fiscal_guardar', { ...POLITICA, regimen: 'otro' }))).toBe('argumentos_invalidos');
    expect(codigoDe(await dueno.herramienta('politica_fiscal_guardar', { ...POLITICA, mesesParaUsarCredito: 13 }))).toBe('argumentos_invalidos');
    expect(codigoDe(await dueno.herramienta('politica_fiscal_guardar', { ...POLITICA, tasaIgvMilesimas: 40_000 }))).toBe('argumentos_invalidos');
    expect(codigoDe(await dueno.herramienta('politica_fiscal_guardar', { ...POLITICA, reglasDeSerie: [{ prefijo: 'F-1', tipo: '01' }] }))).toBe('argumentos_invalidos');
  });

  it('quien solo lee la ve pero no la cambia, y otra empresa no la toca', async () => {
    expect(await datosDe(lector, 'politica_fiscal_ver')).toMatchObject({ regimen: 'general' });
    expect(codigoDe(await lector.herramienta('politica_fiscal_guardar', POLITICA))).toBe('modulo_solo_lectura');
    expect(await datosDe(otraDueña, 'politica_fiscal_ver')).toMatchObject({ personalizada: false, regimen: 'rmt' });
  });
});

describe('periodo de declaración', () => {
  it('sin periodo se declara en el mes de la emisión', async () => {
    expect(await datosDe(dueno, 'comprobante_registrar', compra())).toMatchObject({ fechaEmision: '2026-10-20', periodo: '2026-10' });
  });

  it('una compra que llegó tarde se declara en el mes que se indique, dentro del plazo de la política', async () => {
    expect(await datosDe(dueno, 'comprobante_registrar', compra({ numero: '2', periodo: '2026-12' }))).toMatchObject({ fechaEmision: '2026-10-20', periodo: '2026-12' });
    // El mismo mes de la emisión es lo normal: no se guarda aparte.
    expect(await datosDe(dueno, 'comprobante_registrar', compra({ numero: '3', periodo: '2026-10' }))).toMatchObject({ periodo: '2026-10' });
    const lista = await datosDe(dueno, 'comprobantes_listar', { sentido: 'compra' });
    expect(lista.items.find((c: any) => c.numero === '2')).toMatchObject({ periodo: '2026-12' });
  });

  it('no deja declarar antes de la emisión ni después del plazo (3 meses en esta empresa)', async () => {
    expect(codigoDe(await dueno.herramienta('comprobante_registrar', compra({ numero: '4', periodo: '2026-09' })))).toBe('argumentos_invalidos');
    expect(codigoDe(await dueno.herramienta('comprobante_registrar', compra({ numero: '5', periodo: '2027-02' })))).toBe('argumentos_invalidos');
    expect((await dueno.herramienta('comprobante_registrar', compra({ numero: '6', periodo: '2027-02' }))).cuerpo.error.mensaje).toContain('3 meses');
    // Octubre a enero son justo 3 meses: entra.
    expect((await dueno.herramienta('comprobante_registrar', compra({ numero: '8', periodo: '2027-01' }))).cuerpo.ok).toBe(true);
    expect(codigoDe(await dueno.herramienta('comprobante_registrar', compra({ numero: '7', periodo: '26-11' })))).toBe('argumentos_invalidos');
  });
});
