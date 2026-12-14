import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { abrirSesion, agregarMiembro, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirPool, comoEmpresa } from '../../../pruebas/base-de-pruebas.js';
import { codigoDe, confirmando, datosDe, HOY } from './pruebas-de-registro.js';

// Constancia de cancelación por HTTP real: se emite con saldo cero y la base la anula sola si deja de ser cierta.

let app: AppDePruebas;
let appPool: pg.Pool;
let dueno: Sesion;
let lector: Sesion;
let ajeno: Sesion;
let A: string;
let contacto: string;

const CC = (n: number) => `CC-${HOY.anio}-${String(n).padStart(4, '0')}`;

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  [dueno, lector, ajeno] = await Promise.all(['Dueña', 'Lector', 'Ajeno'].map((n) => abrirSesion(app, n)));
  A = await crearEmpresa(dueno, 'Constancias A');
  await crearEmpresa(ajeno, 'Constancias B');
  await agregarMiembro(app, A, lector, { modulo: 'registro', nivel: 'lectura', alcance: 'todos' });
  contacto = (await datosDe(dueno, 'clientes_crear', { nombre: 'Imprenta Sol', clase: 'empresa', documentoTipo: 'ruc', documentoNumero: '20601234567' })).id;
});
afterAll(async () => {
  await app.cerrar();
  await appPool.end();
});

/** Una deuda por cobrar de S/ 240.00 con S/ 100.00 de adelanto; `cancelar` abona el resto. */
async function deudaConAdelanto(extra: Record<string, unknown> = {}) {
  const r = await datosDe(dueno, 'deuda_crear_con_adelanto', { tipo: 'por_cobrar', contactoId: contacto, concepto: 'Contrato de volantes', totalCentimos: 24_000, adelantoCentimos: 10_000, ...extra });
  return { id: r.deuda.id as string, adelantoId: r.movimiento.id as string };
}
const cancelar = (id: string) => datosDe(dueno, 'deuda_abonar', { id, montoCentimos: 14_000, medioDePago: 'yape' });
const emitir = (s: Sesion, deudaId: string) => s.herramienta('constancia_emitir', { deudaId });
const listar = async (deudaId: string) => (await datosDe(dueno, 'constancias_listar', { deudaId })).items;

describe('constancia_emitir', () => {
  it('con saldo no se emite; pagada, lleva número, cliente y cada pago; repetir devuelve la misma', async () => {
    const d = await deudaConAdelanto();
    const antes = await emitir(dueno, d.id);
    expect(codigoDe(antes)).toBe('conflicto');
    expect(antes.cuerpo.error.mensaje).toMatch(/falta cobrar S\/ 140\.00/);

    await cancelar(d.id);
    const { constancia, yaExistia } = await datosDe(dueno, 'constancia_emitir', { deudaId: d.id });
    expect(yaExistia).toBe(false);
    expect(constancia).toMatchObject({ codigo: CC(1), estado: 'vigente', clienteNombre: 'Imprenta Sol', clienteDocumento: 'RUC 20601234567', concepto: 'Contrato de volantes', totalCentimos: 24_000, totalOriginalCentimos: 24_000, aFavorCentimos: 0, emitidaPorNombre: 'Dueña' });
    expect(constancia.pagos.map((p: { montoCentimos: number; medio: string }) => [p.montoCentimos, p.medio])).toEqual([[10_000, 'efectivo'], [14_000, 'yape']]);

    const otra = await datosDe(dueno, 'constancia_emitir', { deudaId: d.id });
    expect(otra).toMatchObject({ yaExistia: true, constancia: { id: constancia.id, codigo: CC(1) } });
    expect(await listar(d.id)).toHaveLength(1);
  });

  it('una cuenta por pagar no tiene constancia', async () => {
    const d = await datosDe(dueno, 'deuda_crear', { tipo: 'por_pagar', contactoId: contacto, concepto: 'Papel', totalCentimos: 5_000 });
    await datosDe(dueno, 'deuda_abonar', { id: d.id, montoCentimos: 5_000 });
    expect(codigoDe(await emitir(dueno, d.id))).toBe('conflicto');
  });

  it('solo lectura puede verla y no emitirla; otra empresa no la encuentra', async () => {
    const d = await deudaConAdelanto({ concepto: 'Permisos' });
    await cancelar(d.id);
    expect(codigoDe(await emitir(lector, d.id))).toBe('modulo_solo_lectura');
    expect((await datosDe(lector, 'constancias_listar', { deudaId: d.id })).items).toEqual([]);
    expect(codigoDe(await emitir(ajeno, d.id))).toBe('no_encontrado');
    expect(codigoDe(await ajeno.herramienta('constancias_listar', { deudaId: d.id }))).toBe('no_encontrado');
    expect(codigoDe(await emitir(dueno, randomUUID()))).toBe('no_encontrado');
  });
});

describe('anulación sola', () => {
  it('anular un pago la anula con su motivo; al volver a cancelar sale una con número nuevo', async () => {
    const d = await deudaConAdelanto({ concepto: 'Se anula' });
    await cancelar(d.id);
    const primera = (await datosDe(dueno, 'constancia_emitir', { deudaId: d.id })).constancia;
    await confirmando(dueno, 'movimiento_anular', { id: d.adelantoId, motivo: 'Yape rechazado' });
    expect(await listar(d.id)).toMatchObject([{ id: primera.id, estado: 'anulada', motivoAnulacion: 'Se anuló un pago de la deuda' }]);
    expect((await listar(d.id))[0].anuladaEn).not.toBeNull();

    await datosDe(dueno, 'deuda_abonar', { id: d.id, montoCentimos: 10_000 });
    const segunda = (await datosDe(dueno, 'constancia_emitir', { deudaId: d.id })).constancia;
    expect(segunda.codigo).not.toBe(primera.codigo);
    expect((await listar(d.id)).map((c: { estado: string }) => c.estado)).toEqual(['vigente', 'anulada']);
  });

  it('un ajuste que solo deja saldo a favor también la anula, y la nueva muestra la rebaja', async () => {
    const d = await deudaConAdelanto({ concepto: 'Rebaja' });
    await cancelar(d.id);
    await datosDe(dueno, 'constancia_emitir', { deudaId: d.id });
    await datosDe(dueno, 'deuda_ajustar', { id: d.id, nuevoTotalCentimos: 20_000, motivoCodigo: 'precio_acordado', motivoTexto: 'Descuento por volumen' });
    expect(await listar(d.id)).toMatchObject([{ estado: 'anulada', motivoAnulacion: 'Se ajustó el total de la deuda' }]);
    const nueva = (await datosDe(dueno, 'constancia_emitir', { deudaId: d.id })).constancia;
    expect(nueva).toMatchObject({ totalCentimos: 24_000, aFavorCentimos: 4_000, ajustes: [{ motivo: 'Precio acordado' }] });
    expect(JSON.stringify(nueva)).not.toContain('Descuento por volumen');
  });

  it('la aplicación no puede reescribir ni borrar lo que dice una constancia', async () => {
    const intentar = (sql: string) => comoEmpresa(appPool, A, (c) => c.query(sql));
    await expect(intentar('update registro.constancias set total_centimos = 1')).rejects.toThrow(/permission denied/);
    await expect(intentar('delete from registro.constancias')).rejects.toThrow(/permission denied/);
  });
});

describe('orden de producción pagada por adelantado', () => {
  it('nace como deuda pagada, y por eso se le puede dar constancia', async () => {
    const d = await deudaConAdelanto({ concepto: 'Orden pagada', adelantoCentimos: 24_000, origenTipo: 'produccion', origenId: randomUUID() });
    expect((await datosDe(dueno, 'deuda_ver', { id: d.id })).estado).toBe('pagada');
    expect((await datosDe(dueno, 'constancia_emitir', { deudaId: d.id })).constancia.pagos).toHaveLength(1);
  });
});
