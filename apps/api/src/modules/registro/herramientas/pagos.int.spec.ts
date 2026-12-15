import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirPool, comoEmpresa } from '../../../pruebas/base-de-pruebas.js';
import { asegurarClaveDeCifrado } from '../../../pruebas/clave-de-cifrado.js';
import { aprobar, crearEquipo, cuentaVerificada, deudaPorPagar, eventosDePagos, programar, proveedorDe, type Equipo } from './pruebas-de-pagos.js';
import { codigoDe, confirmando, datosDe, diaMas, HOY } from './pruebas-de-registro.js';

// Pagos a proveedores por HTTP real (P1/P2): el recorrido completo, quién aprueba, la segunda aprobación, el saldo, los duplicados,
// los permisos y que la historia de hechos no se pueda tocar. Los topes y el modo de un solo usuario están en `pagos-config.int.spec.ts`.

let app: AppDePruebas;
let appPool: pg.Pool;
let ownerPool: pg.Pool;
let E: Equipo;
let proveedor: string;
let cuenta: string;

const PAG = (n: number) => `PAG-${HOY.anio}-${String(n).padStart(4, '0')}`;
const acciones = async (pagoId: string) => (await eventosDePagos(appPool, E.empresa, 'pago_id = $1', [pagoId])).map((e) => e.accion);
/** Una deuda nueva y un pago programado por la dueña sobre ella, con la cuenta verificada. */
const pagoNuevo = async (monto: number, extra: Record<string, unknown> = {}) => {
  const deuda = await deudaPorPagar(E.dueno, proveedor, monto, 12);
  return (await programar(E.dueno, { deudaId: deuda.id, cuentaDestinoId: cuenta, ...extra })).pago;
};

beforeAll(async () => {
  asegurarClaveDeCifrado();
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  ownerPool = abrirPool('owner');
  E = await crearEquipo(app, 'Pagos A');
  proveedor = await proveedorDe(E.dueno, 'Papelera Lima');
  cuenta = await cuentaVerificada(E.dueno, E.beto, proveedor);
});
afterAll(async () => {
  await app.cerrar();
  await Promise.all([appPool.end(), ownerPool.end()]);
});

describe('el recorrido de un pago', () => {
  it('programar, aprobar, rechazar, corregir, aprobar de nuevo y anular dejan un hecho por cada paso', async () => {
    const deuda = await deudaPorPagar(E.dueno, proveedor, 30_000);
    const hecho = await programar(E.dueno, { deudaId: deuda.id, cuentaDestinoId: cuenta });
    const pago = hecho.pago;
    expect(hecho.deudaCreada).toBe(false);
    expect(pago).toMatchObject({ estado: 'pendiente', montoCentimos: 30_000, moneda: 'PEN', aprobacionesNecesarias: 1, aprobadores: [], proveedorId: proveedor });
    expect(pago.codigo).toMatch(new RegExp(`^PAG-${HOY.anio}-\\d{4}$`));
    expect(pago.cuentaDestino).toMatchObject({ id: cuenta, banco: 'bcp', ultimos4: '0123', estado: 'verificada' });
    expect(JSON.stringify(pago)).not.toContain('19412345670123');

    const aprobado = await aprobar(E.beto, [pago.id]);
    expect(aprobado.omitidos).toEqual([]);
    expect(aprobado.pagos[0]).toMatchObject({ id: pago.id, estado: 'aprobado', aprobadores: [E.beto.usuarioId] });
    expect(aprobado.pagos[0].aprobadoEn).not.toBeNull();

    const rechazado = (await datosDe(E.carla, 'pagos_rechazar', { ids: [pago.id], motivo: 'El monto no coincide con la factura' })).pagos[0];
    expect(rechazado).toMatchObject({ estado: 'rechazado', aprobadores: [], aprobadoEn: null, rechazadoPor: E.carla.usuarioId, motivoRechazo: 'El monto no coincide con la factura' });

    const corregido = await datosDe(E.dueno, 'pago_editar', { id: pago.id, montoCentimos: 28_000 });
    expect(corregido).toMatchObject({ estado: 'pendiente', montoCentimos: 28_000, motivoRechazo: null, rechazadoEn: null });
    expect((await aprobar(E.carla, [pago.id])).pagos[0].estado).toBe('aprobado');

    const anulado = await datosDe(E.dueno, 'pago_anular', { id: pago.id, motivo: 'Se pagó en efectivo' });
    expect(anulado).toMatchObject({ estado: 'anulado', anuladoPor: E.dueno.usuarioId, motivoAnulacion: 'Se pagó en efectivo' });

    expect(await acciones(pago.id)).toEqual(['programado', 'aprobado', 'rechazado', 'editado', 'aprobado', 'anulado']);
    const hechos = await eventosDePagos(appPool, E.empresa, 'pago_id = $1', [pago.id]);
    expect(hechos.map((h) => [h.estado_anterior, h.estado_nuevo])).toEqual([
      [null, 'pendiente'], ['pendiente', 'aprobado'], ['aprobado', 'rechazado'], ['rechazado', 'pendiente'], ['pendiente', 'aprobado'], ['aprobado', 'anulado'],
    ]);
    expect(hechos.map((h) => h.usuario_id)).toEqual([E.dueno, E.beto, E.carla, E.dueno, E.carla, E.dueno].map((s) => s.usuarioId));
    expect(hechos[2]!.motivo).toBe('El monto no coincide con la factura');

    const ver = await datosDe(E.lector, 'pago_ver', { id: pago.id });
    expect(ver.pago.estado).toBe('anulado');
    // El más reciente primero.
    expect(ver.eventos.map((e: any) => e.accion)).toEqual(['anulado', 'aprobado', 'editado', 'rechazado', 'aprobado', 'programado']);
  });

  it('sin deuda, programar la crea en la misma operación y un pago programado con clave repetida no se duplica', async () => {
    const args = { proveedorId: proveedor, concepto: 'Tinta negra', montoCentimos: 12_345, venceEn: diaMas(5), cuentaDestinoId: cuenta };
    const r = await E.dueno.herramienta('pago_programar', args, { clave: 'clave-tinta-1' });
    expect(r.cuerpo.ok).toBe(true);
    expect(r.cuerpo.datos.deudaCreada).toBe(true);
    const otra = await E.dueno.herramienta('pago_programar', args, { clave: 'clave-tinta-1' });
    expect(otra.cuerpo.datos.pago.id).toBe(r.cuerpo.datos.pago.id);
    const deuda = await datosDe(E.dueno, 'deuda_ver', { id: r.cuerpo.datos.pago.deudaId });
    expect(deuda).toMatchObject({ tipo: 'por_pagar', totalCentimos: 12_345, concepto: 'Tinta negra' });
  });
});

describe('quién puede aprobar', () => {
  it('quien programó el pago no lo aprueba; otra persona sí, y nada cambia para el primero', async () => {
    const pago = await pagoNuevo(20_000);
    const propio = await aprobar(E.dueno, [pago.id]);
    expect(propio.pagos).toEqual([]);
    expect(propio.omitidos).toEqual([{ id: pago.id, codigo: pago.codigo, mensaje: expect.stringContaining('programaste tú') }]);
    expect((await datosDe(E.dueno, 'pago_ver', { id: pago.id })).pago.estado).toBe('pendiente');
    expect(await acciones(pago.id)).toEqual(['programado']);
    expect((await aprobar(E.beto, [pago.id])).pagos[0].estado).toBe('aprobado');
  });

  it('desde el umbral hacen falta dos personas distintas: la misma no cuenta dos veces y quien programó no es una de ellas', async () => {
    const pago = await pagoNuevo(60_000);
    expect(pago.aprobacionesNecesarias).toBe(2);
    const primera = await aprobar(E.beto, [pago.id]);
    expect(primera.pagos[0]).toMatchObject({ estado: 'pendiente', aprobadores: [E.beto.usuarioId] });
    const repetida = await aprobar(E.beto, [pago.id]);
    expect(repetida.pagos).toEqual([]);
    expect(repetida.omitidos[0]!.mensaje).toContain('Ya aprobaste');
    expect((await aprobar(E.dueno, [pago.id])).omitidos[0]!.mensaje).toContain('programaste tú');
    const segunda = await aprobar(E.carla, [pago.id]);
    expect(segunda.pagos[0]).toMatchObject({ estado: 'aprobado', aprobadores: [E.beto.usuarioId, E.carla.usuarioId] });
    expect(await acciones(pago.id)).toEqual(['programado', 'primera_aprobacion', 'aprobado']);
  });

  it('editar o rechazar un pago con una aprobación borra esa aprobación', async () => {
    const pago = await pagoNuevo(70_000);
    await aprobar(E.beto, [pago.id]);
    const editado = await datosDe(E.dueno, 'pago_editar', { id: pago.id, concepto: 'Resmas A4 y sobres' });
    expect(editado).toMatchObject({ estado: 'pendiente', aprobadores: [] });
    expect((await aprobar(E.carla, [pago.id])).pagos[0]!.aprobadores).toEqual([E.carla.usuarioId]);
  });

  it('un lote parcial: aprueba los que pasan, informa los que no y no toca los demás', async () => {
    const buenos = [await pagoNuevo(10_000), await pagoNuevo(11_000)];
    const sinCuenta = (await programar(E.dueno, { deudaId: (await deudaPorPagar(E.dueno, proveedor, 9_000)).id })).pago;
    const r = await aprobar(E.beto, [buenos[0]!.id, sinCuenta.id, buenos[1]!.id]);
    expect(r.pagos.map((p) => p.id).sort()).toEqual(buenos.map((p) => p.id).sort());
    expect(r.omitidos).toEqual([{ id: sinCuenta.id, codigo: sinCuenta.codigo, mensaje: expect.stringContaining('cuenta') }]);
    expect((await datosDe(E.beto, 'pago_ver', { id: sinCuenta.id })).pago.estado).toBe('pendiente');
  });

  it('la aprobación es crítica: pide confirmación y solo aprueba con ella', async () => {
    const pago = await pagoNuevo(15_000);
    const pide = await E.beto.herramienta('pagos_aprobar', { ids: [pago.id] });
    expect(pide.cuerpo.requiereConfirmacion.resumen).toContain('Aprobarás 1 pago por S/ 150.00');
    expect((await datosDe(E.beto, 'pago_ver', { id: pago.id })).pago.estado).toBe('pendiente');
    const ok = (await confirmando(E.beto, 'pagos_aprobar', { ids: [pago.id] })).respuesta;
    expect(ok.cuerpo.datos.pagos[0].estado).toBe('aprobado');
  });
});

describe('saldo y duplicados', () => {
  it('lo programado no pasa de lo que queda por pagar de la deuda, contando los otros pagos', async () => {
    const deuda = await deudaPorPagar(E.dueno, proveedor, 50_000, 30);
    const sinMonto = await programar(E.dueno, { deudaId: deuda.id, montoCentimos: 20_000, venceEn: diaMas(20) });
    expect(sinMonto.pago.montoCentimos).toBe(20_000);
    const demasiado = await E.dueno.herramienta('pago_programar', { deudaId: deuda.id, montoCentimos: 40_000, venceEn: diaMas(25) });
    expect(demasiado.estado).toBe(409);
    expect(codigoDe(demasiado)).toBe('conflicto');
    const resto = await programar(E.dueno, { deudaId: deuda.id, venceEn: diaMas(25) });
    expect(resto.pago.montoCentimos).toBe(30_000);
    const nada = await E.dueno.herramienta('pago_programar', { deudaId: deuda.id, venceEn: diaMas(28) });
    expect(codigoDe(nada)).toBe('conflicto');
  });

  it('un pago igual (mismo proveedor y monto, vencimiento cercano) se avisa con las candidatas y se confirma a propósito', async () => {
    const d1 = await deudaPorPagar(E.dueno, proveedor, 33_300, 40);
    const primero = (await programar(E.dueno, { deudaId: d1.id })).pago;
    const d2 = await deudaPorPagar(E.dueno, proveedor, 33_300, 41);
    const aviso = await E.dueno.herramienta('pago_programar', { deudaId: d2.id });
    expect(aviso.estado).toBe(409);
    expect(codigoDe(aviso)).toBe('conflicto');
    expect(aviso.cuerpo.error.candidatas.map((c: any) => c.id)).toEqual([primero.id]);
    const seguido = await programar(E.dueno, { deudaId: d2.id, confirmarDuplicado: true });
    expect(seguido.pago.montoCentimos).toBe(33_300);
    const lejos = await deudaPorPagar(E.dueno, proveedor, 33_300, 60);
    expect((await programar(E.dueno, { deudaId: lejos.id })).pago.estado).toBe('pendiente');
    expect((await eventosDePagos(appPool, E.empresa, `pago_id = $1`, [seguido.pago.id]))[0]!.datos.duplicadoConfirmado).toBe(true);
  });

  it('no se aprueba si la deuda ya se pagó por otro lado, y el pago sigue pendiente', async () => {
    const deuda = await deudaPorPagar(E.dueno, proveedor, 25_000, 15);
    const pago = (await programar(E.dueno, { deudaId: deuda.id, cuentaDestinoId: cuenta })).pago;
    await datosDe(E.dueno, 'deuda_abonar', { id: deuda.id, montoCentimos: 25_000 });
    const r = await aprobar(E.beto, [pago.id]);
    expect(r.pagos).toEqual([]);
    expect(r.omitidos).toHaveLength(1);
    expect((await datosDe(E.beto, 'pago_ver', { id: pago.id })).pago.estado).toBe('pendiente');
  });
});

describe('estados, permisos e historia', () => {
  it('un pago aprobado no se edita, uno anulado no vuelve, y rechazar uno anulado se informa', async () => {
    const pago = await pagoNuevo(18_000);
    await aprobar(E.beto, [pago.id]);
    expect(codigoDe(await E.dueno.herramienta('pago_editar', { id: pago.id, montoCentimos: 1_000 }))).toBe('conflicto');
    await datosDe(E.dueno, 'pago_anular', { id: pago.id, motivo: 'Ya no se compra' });
    expect(codigoDe(await E.dueno.herramienta('pago_anular', { id: pago.id, motivo: 'otra vez' }))).toBe('conflicto');
    const r = await datosDe(E.beto, 'pagos_rechazar', { ids: [pago.id], motivo: 'tarde' });
    expect(r.pagos).toEqual([]);
    expect(r.omitidos).toHaveLength(1);
  });

  it('el nivel de lectura ve los pagos pero no programa, aprueba, rechaza ni anula', async () => {
    const pago = await pagoNuevo(14_000);
    expect((await datosDe(E.lector, 'pagos_listar', {})).items.some((p: any) => p.id === pago.id)).toBe(true);
    for (const [nombre, args] of [
      ['pago_programar', { deudaId: (await deudaPorPagar(E.dueno, proveedor, 5_000)).id }],
      ['pagos_aprobar', { ids: [pago.id] }],
      ['pagos_rechazar', { ids: [pago.id], motivo: 'x' }],
      ['pago_anular', { id: pago.id, motivo: 'x' }],
      ['pago_editar', { id: pago.id, concepto: 'x' }],
    ] as const) {
      const r = await E.lector.herramienta(nombre, args);
      expect(codigoDe(r), nombre).toBe('modulo_solo_lectura');
    }
    expect((await datosDe(E.dueno, 'pago_ver', { id: pago.id })).pago.estado).toBe('pendiente');
  });

  it('el listado filtra por estado y por proveedor', async () => {
    const aprobados = (await datosDe(E.lector, 'pagos_listar', { estado: 'aprobado' })).items;
    expect(aprobados.length).toBeGreaterThan(0);
    expect(aprobados.every((p: any) => p.estado === 'aprobado')).toBe(true);
    const otro = await proveedorDe(E.dueno, 'Otro proveedor');
    expect((await datosDe(E.lector, 'pagos_listar', { proveedorId: otro })).items).toEqual([]);
  });

  it('la historia no se modifica ni se borra, ni siquiera con acceso total a la base', async () => {
    const pago = await pagoNuevo(16_000);
    const cambia = (pool: pg.Pool, sql: string) => comoEmpresa(pool, E.empresa, (c) => c.query(sql, [pago.id]));
    for (const pool of [appPool, ownerPool]) {
      await expect(cambia(pool, `update registro.pago_eventos set motivo = 'x' where pago_id = $1`)).rejects.toThrow();
      await expect(cambia(pool, `delete from registro.pago_eventos where pago_id = $1`)).rejects.toThrow();
    }
    await expect(cambia(appPool, `delete from registro.pagos where id = $1`)).rejects.toThrow();
    expect(await acciones(pago.id)).toEqual(['programado']);
  });

  it('las filas del pago y de sus hechos llevan la empresa y la persona de la sesión, no la que diga quien llama', async () => {
    const pago = await pagoNuevo(17_000);
    const r = await E.dueno.herramienta('pago_anular', { id: pago.id, motivo: 'x', usuarioId: 'otra', empresaId: 'otra' });
    expect(r.estado).toBe(400);
    const [e] = await eventosDePagos(appPool, E.empresa, 'pago_id = $1', [pago.id]);
    expect(e!.usuario_id).toBe(E.dueno.usuarioId);
  });
});
