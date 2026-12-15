import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirPool, comoEmpresa } from '../../../pruebas/base-de-pruebas.js';
import { asegurarClaveDeCifrado } from '../../../pruebas/clave-de-cifrado.js';
import { armar, cajaDe, PNG, pagoAprobado } from './pruebas-de-lotes.js';
import { crearEquipo, cuentaVerificada, deudaPorPagar, eventosDePagos, NUMERO_DE_CUENTA, proveedorDe, type Equipo } from './pruebas-de-pagos.js';
import { codigoDe, confirmando, datosDe, HOY } from './pruebas-de-registro.js';

// Lotes de pago por HTTP real (P3): el recorrido completo programar → aprobar → armar → exportar → pagar → cerrar, y las reglas de
// armar, sacar, anular, fallar y pagar. El CSV, los comprobantes, el resumen y las dos empresas están en sus propios archivos.

let app: AppDePruebas;
let appPool: pg.Pool;
let ownerPool: pg.Pool;
let E: Equipo;
let proveedor: string;
let cuenta: string;
let caja: string;

const LOT = (n: number) => `LOT-${HOY.anio}-${String(n).padStart(4, '0')}`;
const aprobado = (monto: number) => pagoAprobado({ proveedor, cuenta }, E.dueno, E.beto, monto);
const acciones = async (donde: string, params: unknown[]) => (await eventosDePagos(appPool, E.empresa, donde, params)).map((e) => e.accion);
const pagar = (s: Equipo['dueno'], id: string, extra: Record<string, unknown> = {}, clave?: string) => s.herramienta('pago_marcar_pagado', { id, numeroDeOperacion: 'OP-1', cuentaId: caja, ...extra }, { clave });

beforeAll(async () => {
  asegurarClaveDeCifrado();
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  ownerPool = abrirPool('owner');
  E = await crearEquipo(app, 'Lotes A');
  proveedor = await proveedorDe(E.dueno, 'Papelera Lima');
  cuenta = await cuentaVerificada(E.dueno, E.beto, proveedor);
  caja = await cajaDe(E.dueno);
  // Muchos pagos en un día: se sube el máximo por día para que las pruebas no choquen con el tope (el tope tiene su propia prueba).
  await confirmando(E.dueno, 'pagos_config_cambiar', { moneda: 'PEN', maxPorPagoCentimos: 100_000, maxPorDiaCentimos: 50_000_000, motivo: 'Pruebas de lotes' });
});
afterAll(async () => {
  await app.cerrar();
  await Promise.all([appPool.end(), ownerPool.end()]);
});

describe('el recorrido completo de un lote', () => {
  it('programar, aprobar, armar, exportar, pagar y cerrar: la deuda baja, el movimiento existe y el lote cuadra', async () => {
    const p1 = await aprobado(30_000);
    const p2 = await aprobado(20_000);
    expect(p1.estado).toBe('aprobado');

    // Armar: quien arma es una tercera persona; el lote suma 500.00 y anota la cuenta pagadora sin número.
    const hecho = await armar(E.carla, [p1.id, p2.id], { cuentaId: caja, cuentaPagadoraAlias: 'BCP soles empresa', cuentaPagadoraBanco: 'bcp', cuentaPagadoraUltimos4: '4821' });
    expect(hecho.lote).toMatchObject({ codigo: expect.stringMatching(/^LOT-\d{4}-\d{4}$/), estado: 'armado', moneda: 'PEN', totalCentimos: 50_000, cantidadDePagos: 2, cantidadPagados: 0, cuentaId: caja, creadoPor: E.carla.usuarioId });
    expect(hecho.lote.cuentaPagadora).toEqual({ alias: 'BCP soles empresa', banco: 'bcp', ultimos4: '4821' });
    expect(hecho.pagos.map((p: any) => [p.estado, p.loteId])).toEqual([['en_lote', hecho.lote.id], ['en_lote', hecho.lote.id]]);
    expect(JSON.stringify(hecho)).not.toContain(NUMERO_DE_CUENTA);
    const lote = hecho.lote.id as string;

    // Verlo y listarlo: quien solo lee ve el lote y sus hechos, nunca un número.
    const ver = await datosDe(E.lector, 'lote_ver', { id: lote });
    expect(ver.pagos).toHaveLength(2);
    expect(ver.eventos.map((e: any) => e.accion)).toContain('lote_armado');
    expect(JSON.stringify(ver)).not.toContain(NUMERO_DE_CUENTA);
    const lista = (await datosDe(E.lector, 'lotes_listar', {})).items;
    expect(lista.map((l: any) => l.id)).toEqual([lote]);
    expect(JSON.stringify(lista)).not.toContain(NUMERO_DE_CUENTA);

    // Exportar: lo pide con confirmación y el resumen no revela el número.
    const pide = await E.carla.herramienta('lote_exportar', { id: lote });
    expect(pide.cuerpo.requiereConfirmacion.resumen).toContain('2 pagos');
    expect(pide.cuerpo.requiereConfirmacion.resumen).not.toContain(NUMERO_DE_CUENTA);
    const exp = (await confirmando(E.carla, 'lote_exportar', { id: lote })).respuesta.cuerpo.datos;
    expect(exp.lote).toMatchObject({ estado: 'exportado', exportadoPor: E.carla.usuarioId });
    expect(exp.archivo).toMatchObject({ nombre: `${hecho.lote.codigo.toLowerCase()}.csv`, tipoMime: 'text/csv' });
    const lineas = exp.archivo.contenido.trim().split('\r\n');
    expect(lineas).toHaveLength(3);
    expect(lineas[0]).toBe('proveedor,banco,tipo_de_numero,numero,titular,monto,moneda,concepto,codigo_del_pago');
    expect(lineas[1]).toContain(`Papelera Lima,BCP,cuenta,${NUMERO_DE_CUENTA},Papelera Lima SAC,`);
    expect(exp.archivo.contenido).toContain(',300.00,PEN,');
    expect(exp.imprimible).toMatchObject({ vecesExportado: 1, totalCentimos: 50_000, generadoPor: E.carla.usuarioId });
    expect(exp.imprimible.filas).toHaveLength(2);
    expect(exp.imprimible.filas[0].numero).toBe(NUMERO_DE_CUENTA);
    expect(exp.imprimible.porBanco).toEqual([{ banco: 'bcp', nombreDeBanco: 'BCP', cantidad: 2, totalCentimos: 50_000 }]);
    // Exportar otra vez está permitido y deja otro hecho.
    const otra = (await confirmando(E.carla, 'lote_exportar', { id: lote })).respuesta.cuerpo.datos;
    expect(otra.imprimible.vecesExportado).toBe(2);
    expect(await acciones(`lote_id = $1 and entidad = 'lote'`, [lote])).toEqual(['lote_armado', 'exportado', 'exportado']);
    expect(await acciones(`pago_id = $1`, [p1.id])).toEqual(['programado', 'aprobado', 'en_lote', 'exportado', 'exportado']);
    // Los hechos nunca llevan el número.
    const hechos = await eventosDePagos(appPool, E.empresa);
    expect(JSON.stringify(hechos)).not.toContain(NUMERO_DE_CUENTA);

    // Pagar: quien aprobó no paga; otra persona sí, y baja la deuda.
    const noPaga = await pagar(E.beto, p1.id);
    expect(codigoDe(noPaga)).toBe('sin_permiso');
    const clave = 'pagar-p1-1';
    const pagado = await pagar(E.dueno, p1.id, { medioDePago: 'transferencia' }, clave);
    expect(pagado.cuerpo.ok, JSON.stringify(pagado.cuerpo)).toBe(true);
    const r1 = pagado.cuerpo.datos;
    expect(r1.pago).toMatchObject({ estado: 'pagado', loteId: lote });
    expect(r1.pago.movimientoId).toBe(r1.movimientoId);
    expect(r1.pago.pagadoEn).not.toBeNull();
    expect(r1.deuda).toMatchObject({ saldoCentimos: 0, estado: 'pagada' });
    expect(r1.lote).toMatchObject({ estado: 'exportado', cantidadPagados: 1, totalPagadoCentimos: 30_000 });
    const mov = await datosDe(E.dueno, 'movimiento_ver', { id: r1.movimientoId });
    expect(mov).toMatchObject({ tipo: 'egreso', montoCentimos: 30_000, deudaId: p1.deudaId, cuentaId: caja });
    expect((await datosDe(E.lector, 'deuda_ver', { id: p1.deudaId }))).toMatchObject({ abonadoCentimos: 30_000, estado: 'pagada' });
    // Idempotente: repetir con la misma clave devuelve lo mismo y no abona otra vez.
    const repetido = await pagar(E.dueno, p1.id, { medioDePago: 'transferencia' }, clave);
    expect(repetido.cuerpo.datos.movimientoId).toBe(r1.movimientoId);
    expect(codigoDe(await pagar(E.dueno, p1.id))).toBe('conflicto');

    // El último pago cierra el lote.
    const ultimo = (await pagar(E.carla, p2.id, { numeroDeOperacion: undefined, archivo: PNG })).cuerpo.datos;
    expect(ultimo.lote).toMatchObject({ estado: 'cerrado', cantidadPagados: 2, totalCentimos: 50_000, totalPagadoCentimos: 50_000 });
    expect(ultimo.lote.cerradoEn).not.toBeNull();
    expect(await acciones(`lote_id = $1 and entidad = 'lote'`, [lote])).toEqual(['lote_armado', 'exportado', 'exportado', 'lote_cerrado']);
    expect(await acciones(`pago_id = $1`, [p1.id])).toEqual(['programado', 'aprobado', 'en_lote', 'exportado', 'exportado', 'pagado']);
    // Cerrado: ya no se exporta ni se cambia.
    expect(codigoDe((await confirmando(E.carla, 'lote_exportar', { id: lote })).respuesta)).toBe('conflicto');
    expect(codigoDe(await E.carla.herramienta('lote_anular', { id: lote, motivo: 'x' }))).toBe('conflicto');
    expect(codigoDe(await E.carla.herramienta('lote_sacar_pago', { loteId: lote, pagoId: p1.id, motivo: 'x' }))).toBe('conflicto');
  });

  it('los números de lote son correlativos por año', async () => {
    const a = await armar(E.carla, [(await aprobado(11_000)).id]);
    const b = await armar(E.carla, [(await aprobado(12_000)).id]);
    const n = (c: string) => Number(c.split('-')[2]);
    expect(n(b.lote.codigo)).toBe(n(a.lote.codigo) + 1);
    expect(a.lote.codigo).toMatch(new RegExp(`^LOT-${HOY.anio}-`));
    expect(LOT(1)).toMatch(/^LOT-/);
  });
});

describe('armar un lote', () => {
  it('rechaza todo el lote si un pago no está aprobado, y no cambia nada', async () => {
    const bueno = await aprobado(13_000);
    const deuda = await deudaPorPagar(E.dueno, proveedor, 14_000, 12);
    const pendiente = (await datosDe(E.dueno, 'pago_programar', { deudaId: deuda.id, cuentaDestinoId: cuenta, confirmarDuplicado: true })).pago;
    const r = await E.carla.herramienta('lote_armar', { pagoIds: [bueno.id, pendiente.id] });
    expect(codigoDe(r)).toBe('conflicto');
    expect(r.cuerpo.error.mensaje).toContain('está pendiente');
    expect((await datosDe(E.carla, 'pago_ver', { id: bueno.id })).pago).toMatchObject({ estado: 'aprobado', loteId: null });
  });

  it('un pago que no existe, o repetido, o ninguno, se rechaza', async () => {
    const p = await aprobado(15_000);
    expect(codigoDe(await E.carla.herramienta('lote_armar', { pagoIds: [p.id, '0192f0c4-7b1e-7000-8000-00000000ffff'] }))).toBe('no_encontrado');
    expect(codigoDe(await E.carla.herramienta('lote_armar', { pagoIds: [p.id, p.id] }))).toBe('argumentos_invalidos');
    expect(codigoDe(await E.carla.herramienta('lote_armar', { pagoIds: [] }))).toBe('argumentos_invalidos');
  });

  it('la cuenta pagadora no admite un número completo ni más de 4 cifras', async () => {
    const p = await aprobado(15_500);
    expect(codigoDe(await E.carla.herramienta('lote_armar', { pagoIds: [p.id], cuentaPagadoraAlias: 'Cuenta 19412345670123' }))).toBe('argumentos_invalidos');
    expect(codigoDe(await E.carla.herramienta('lote_armar', { pagoIds: [p.id], cuentaPagadoraUltimos4: '12345' }))).toBe('argumentos_invalidos');
    expect(codigoDe(await E.carla.herramienta('lote_armar', { pagoIds: [p.id], cuentaPagadoraBanco: 'inventado' }))).toBe('argumentos_invalidos');
    expect(codigoDe(await E.carla.herramienta('lote_armar', { pagoIds: [p.id], cuentaId: '0192f0c4-7b1e-7000-8000-00000000ffff' }))).toBe('no_encontrado');
  });

  it('si la cuenta del proveedor se inactiva después de aprobar, el lote no se arma', async () => {
    const prov = await proveedorDe(E.dueno, 'Proveedor que cambia de cuenta');
    const vieja = await cuentaVerificada(E.dueno, E.beto, prov, { numero: '55566677788899' });
    const p = await pagoAprobado({ proveedor: prov, cuenta: vieja }, E.dueno, E.beto, 16_000);
    await datosDe(E.dueno, 'cuenta_proveedor_desactivar', { id: vieja, motivo: 'El proveedor cerró la cuenta' });
    const r = await E.carla.herramienta('lote_armar', { pagoIds: [p.id] });
    expect(codigoDe(r)).toBe('conflicto');
    expect(r.cuerpo.error.mensaje).toContain('inactiva');
    expect((await datosDe(E.carla, 'pago_ver', { id: p.id })).pago.estado).toBe('aprobado');
  });

  it('si la cuenta se inactiva con el lote armado, no se exporta; se saca el pago y se exporta el resto', async () => {
    const prov = await proveedorDe(E.dueno, 'Otro proveedor de cuenta');
    const vieja = await cuentaVerificada(E.dueno, E.beto, prov, { numero: '77788899900011' });
    const malo = await pagoAprobado({ proveedor: prov, cuenta: vieja }, E.dueno, E.beto, 17_000);
    const bueno = await aprobado(18_000);
    const lote = (await armar(E.carla, [malo.id, bueno.id])).lote;
    await datosDe(E.dueno, 'cuenta_proveedor_desactivar', { id: vieja, motivo: 'Cuenta cerrada' });
    const r = (await confirmando(E.carla, 'lote_exportar', { id: lote.id })).respuesta;
    expect(codigoDe(r)).toBe('conflicto');
    expect(r.cuerpo.error.mensaje).toContain('inactiva');
    expect((await datosDe(E.carla, 'lote_ver', { id: lote.id })).lote.estado).toBe('armado');
    await datosDe(E.carla, 'lote_sacar_pago', { loteId: lote.id, pagoId: malo.id, motivo: 'La cuenta se cerró' });
    const ok = (await confirmando(E.carla, 'lote_exportar', { id: lote.id })).respuesta;
    expect(ok.cuerpo.ok).toBe(true);
    expect(ok.cuerpo.datos.imprimible.filas).toHaveLength(1);
  });

  it('vuelve a comprobar el máximo por día: si se bajó el límite después de aprobar, el lote no cabe; y suma los otros lotes del día', async () => {
    const m = await crearEquipo(app, 'Lotes tope');
    const prov = await proveedorDe(m.dueno, 'Papelera Lima');
    const cta = await cuentaVerificada(m.dueno, m.beto, prov);
    const aprob = (monto: number) => pagoAprobado({ proveedor: prov, cuenta: cta }, m.dueno, m.beto, monto);
    const [a, b, c] = [await aprob(40_000), await aprob(40_000), await aprob(40_000)];
    await confirmando(m.dueno, 'pagos_config_cambiar', { moneda: 'PEN', maxPorPagoCentimos: 50_000, maxPorDiaCentimos: 100_000, motivo: 'Bajamos el tope' });
    const todos = await m.carla.herramienta('lote_armar', { pagoIds: [a.id, b.id, c.id] });
    expect(codigoDe(todos)).toBe('conflicto');
    expect(todos.cuerpo.error.mensaje).toContain('máximo por día');
    // Dos caben (800.00 de 1 000.00); el tercero ya no cabe en otro lote del mismo día.
    await armar(m.carla, [a.id, b.id]);
    const otro = await m.carla.herramienta('lote_armar', { pagoIds: [c.id] });
    expect(codigoDe(otro)).toBe('conflicto');
    expect(otro.cuerpo.error.mensaje).toContain('máximo por día');
    expect((await datosDe(m.carla, 'pago_ver', { id: c.id })).pago.estado).toBe('aprobado');
  });
});

describe('sacar un pago, fallar, anular', () => {
  it('sacar un pago lo devuelve a aprobado con su motivo y recalcula el total; fallar lo devuelve a pendiente; el último pagado cierra el lote', async () => {
    const [a, b, c] = [await aprobado(21_000), await aprobado(22_000), await aprobado(23_000)];
    const { lote } = await armar(E.carla, [a.id, b.id, c.id]);
    expect(lote.totalCentimos).toBe(66_000);

    expect(codigoDe(await E.carla.herramienta('lote_sacar_pago', { loteId: lote.id, pagoId: a.id, motivo: '' }))).toBe('argumentos_invalidos');
    const sacado = await datosDe(E.carla, 'lote_sacar_pago', { loteId: lote.id, pagoId: a.id, motivo: 'El proveedor pidió esperar' });
    expect(sacado.lote).toMatchObject({ totalCentimos: 45_000, cantidadDePagos: 2, estado: 'armado' });
    expect(sacado.pagos.map((p: any) => p.id).sort((x: string, y: string) => x.localeCompare(y))).toEqual([b.id, c.id].sort((x, y) => x.localeCompare(y)));
    expect((await datosDe(E.carla, 'pago_ver', { id: a.id })).pago).toMatchObject({ estado: 'aprobado', loteId: null });
    const hecho = (await eventosDePagos(appPool, E.empresa, `pago_id = $1 and accion = 'sacado_del_lote'`, [a.id]))[0]!;
    expect(hecho).toMatchObject({ estado_anterior: 'en_lote', estado_nuevo: 'aprobado', motivo: 'El proveedor pidió esperar' });
    // Ya no está en el lote: no se saca dos veces.
    expect(codigoDe(await E.carla.herramienta('lote_sacar_pago', { loteId: lote.id, pagoId: a.id, motivo: 'otra vez' }))).toBe('conflicto');

    expect(codigoDe(await E.carla.herramienta('pago_marcar_fallido', { id: b.id }))).toBe('argumentos_invalidos');
    const fallido = await datosDe(E.carla, 'pago_marcar_fallido', { id: b.id, motivo: 'El banco rechazó la cuenta: titular distinto' });
    expect(fallido.pago).toMatchObject({ estado: 'pendiente', loteId: null, aprobadores: [], aprobadoEn: null });
    expect(fallido.lote).toMatchObject({ totalCentimos: 23_000, cantidadDePagos: 1, estado: 'armado' });
    expect(await acciones(`pago_id = $1`, [b.id])).toEqual(['programado', 'aprobado', 'en_lote', 'fallo']);
    expect((await eventosDePagos(appPool, E.empresa, `pago_id = $1 and accion = 'fallo'`, [b.id]))[0]!.motivo).toBe('El banco rechazó la cuenta: titular distinto');
    // Un pago pendiente ya no es de ningún lote: no se marca fallido ni pagado.
    expect(codigoDe(await E.carla.herramienta('pago_marcar_fallido', { id: b.id, motivo: 'otra vez' }))).toBe('conflicto');
    expect(codigoDe(await pagar(E.dueno, b.id))).toBe('conflicto');
    // Lo que se sacó vuelve a armarse en otro lote.
    expect((await armar(E.carla, [a.id])).lote.estado).toBe('armado');

    const cerrado = (await pagar(E.dueno, c.id)).cuerpo.datos;
    expect(cerrado.lote).toMatchObject({ estado: 'cerrado', totalCentimos: 23_000, cantidadPagados: 1 });
  });

  it('un lote que se queda sin pagos se anula solo', async () => {
    const p = await aprobado(24_000);
    const { lote } = await armar(E.carla, [p.id]);
    const r = await datosDe(E.carla, 'lote_sacar_pago', { loteId: lote.id, pagoId: p.id, motivo: 'No sale hoy' });
    expect(r.lote).toMatchObject({ estado: 'anulado', motivoAnulacion: 'El lote se quedó sin pagos.' });
    const q = await aprobado(24_500);
    const otro = (await armar(E.carla, [q.id])).lote;
    await datosDe(E.carla, 'pago_marcar_fallido', { id: q.id, motivo: 'Rechazado' });
    expect((await datosDe(E.carla, 'lote_ver', { id: otro.id })).lote.estado).toBe('anulado');
  });

  it('anular un lote devuelve todos sus pagos a aprobado; no se puede si alguno ya está pagado', async () => {
    const [a, b] = [await aprobado(25_000), await aprobado(26_000)];
    const { lote } = await armar(E.carla, [a.id, b.id]);
    const anulado = await datosDe(E.carla, 'lote_anular', { id: lote.id, motivo: 'Se armó con la cuenta equivocada' });
    expect(anulado.lote).toMatchObject({ estado: 'anulado', motivoAnulacion: 'Se armó con la cuenta equivocada', anuladoPor: E.carla.usuarioId });
    expect(anulado.pagos.map((p: any) => [p.estado, p.loteId])).toEqual([['aprobado', null], ['aprobado', null]]);
    expect(await acciones(`lote_id = $1 and entidad = 'lote'`, [lote.id])).toEqual(['lote_armado', 'lote_anulado']);
    expect(codigoDe((await confirmando(E.carla, 'lote_exportar', { id: lote.id })).respuesta)).toBe('conflicto');
    expect(codigoDe(await E.carla.herramienta('lote_anular', { id: lote.id, motivo: 'otra vez' }))).toBe('conflicto');

    const nuevo = (await armar(E.carla, [a.id, b.id])).lote;
    await pagar(E.dueno, a.id);
    const r = await E.carla.herramienta('lote_anular', { id: nuevo.id, motivo: 'Ya pagué uno' });
    expect(codigoDe(r)).toBe('conflicto');
    expect(r.cuerpo.error.mensaje).toContain('ya está pagado');
    expect((await datosDe(E.carla, 'lote_ver', { id: nuevo.id })).pagos.map((p: any) => p.estado).sort((x: string, y: string) => x.localeCompare(y))).toEqual(['en_lote', 'pagado']);
  });
});

describe('marcar pagado', () => {
  it('exige el número de operación o el archivo, una fecha que no sea futura y un archivo válido', async () => {
    const p = await aprobado(27_000);
    await armar(E.carla, [p.id]);
    expect(codigoDe(await E.dueno.herramienta('pago_marcar_pagado', { id: p.id, cuentaId: caja }))).toBe('argumentos_invalidos');
    expect(codigoDe(await pagar(E.dueno, p.id, { fecha: '2999-01-01' }))).toBe('argumentos_invalidos');
    for (const dataUrl of ['data:image/svg+xml;base64,PHN2Zy8+', 'https://malo.pe/voucher.png', 'data:image/png;base64,####', `data:image/png;base64,${'A'.repeat(150_001)}`]) {
      expect(codigoDe(await pagar(E.dueno, p.id, { numeroDeOperacion: undefined, archivo: { nombre: 'x.png', dataUrl } })), dataUrl.slice(0, 30)).toBe('argumentos_invalidos');
    }
    // Dice ser PNG y no lo es.
    expect(codigoDe(await pagar(E.dueno, p.id, { numeroDeOperacion: undefined, archivo: { nombre: 'x.png', dataUrl: `data:image/png;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}` } }))).toBe('argumentos_invalidos');
    expect((await datosDe(E.dueno, 'pago_ver', { id: p.id })).pago.estado).toBe('en_lote');
  });

  it('un pago aprobado que no está en un lote no se marca pagado', async () => {
    const p = await aprobado(28_000);
    expect(codigoDe(await pagar(E.dueno, p.id))).toBe('conflicto');
  });

  it('nunca supera el saldo de la deuda: si se abonó por otro lado, no se paga y no queda nada a medias', async () => {
    const p = await aprobado(29_000);
    const { lote } = await armar(E.carla, [p.id]);
    await datosDe(E.dueno, 'deuda_abonar', { id: p.deudaId, montoCentimos: 10_000, cuentaId: caja, medioDePago: 'efectivo' });
    const r = await pagar(E.dueno, p.id);
    expect(codigoDe(r)).toBe('conflicto');
    expect(r.cuerpo.error.mensaje).toContain('supera el saldo');
    expect((await datosDe(E.dueno, 'lote_ver', { id: lote.id })).pagos[0].estado).toBe('en_lote');
    expect((await datosDe(E.dueno, 'deuda_ver', { id: p.deudaId })).abonadoCentimos).toBe(10_000);
    expect(await acciones(`pago_id = $1`, [p.id])).toEqual(['programado', 'aprobado', 'en_lote']);
  });

  it('guarda el número de operación y el archivo como comprobante, y la fecha del abono es la indicada', async () => {
    const p = await aprobado(31_000);
    await armar(E.carla, [p.id]);
    const ayer = new Date(Date.now() - 86_400_000 - 5 * 3_600_000).toISOString().slice(0, 10);
    const r = (await pagar(E.dueno, p.id, { numeroDeOperacion: 'OP-998877', archivo: PNG, fecha: ayer })).cuerpo.datos;
    const [fila] = await comoEmpresa(appPool, E.empresa, async (c) => (await c.query(`select tipo, numero_de_operacion, archivo_nombre, subido_por from registro.pago_comprobantes where pago_id = $1`, [p.id])).rows);
    expect(fila).toMatchObject({ tipo: 'comprobante', numero_de_operacion: 'OP-998877', archivo_nombre: 'voucher.png', subido_por: E.dueno.usuarioId });
    expect((await datosDe(E.dueno, 'movimiento_ver', { id: r.movimientoId })).fecha).toBe(ayer);
    const [ev] = await eventosDePagos(appPool, E.empresa, `pago_id = $1 and accion = 'pagado'`, [p.id]);
    expect(ev!.datos).toMatchObject({ numeroDeOperacion: 'OP-998877', conArchivo: true, movimientoId: r.movimientoId });
    expect(JSON.stringify(ev)).not.toContain('base64');
  });

  it('el lector no arma, exporta, paga ni falla nada', async () => {
    const p = await aprobado(32_000);
    const { lote } = await armar(E.carla, [p.id]);
    for (const [nombre, args] of [
      ['lote_armar', { pagoIds: [p.id] }],
      ['lote_exportar', { id: lote.id }],
      ['lote_sacar_pago', { loteId: lote.id, pagoId: p.id, motivo: 'x' }],
      ['lote_anular', { id: lote.id, motivo: 'x' }],
      ['pago_marcar_pagado', { id: p.id, numeroDeOperacion: 'x' }],
      ['pago_marcar_fallido', { id: p.id, motivo: 'x' }],
      ['pago_comprobante_subir', { pagoId: p.id, tipo: 'factura', numeroDeOperacion: 'x' }],
    ] as const) {
      expect(codigoDe(await E.lector.herramienta(nombre, args)), nombre).toBe('modulo_solo_lectura');
    }
    expect((await datosDe(E.lector, 'lote_ver', { id: lote.id })).lote.estado).toBe('armado');
  });

  it('la base no deja tocar los hechos de un lote ni borrar un lote', async () => {
    const p = await aprobado(33_000);
    const { lote } = await armar(E.carla, [p.id]);
    const cambia = (pool: pg.Pool, sql: string) => comoEmpresa(pool, E.empresa, (c) => c.query(sql, [lote.id]));
    for (const pool of [appPool, ownerPool]) {
      await expect(cambia(pool, `update registro.pago_eventos set motivo = 'x' where lote_id = $1`)).rejects.toThrow();
      await expect(cambia(pool, `delete from registro.pago_eventos where lote_id = $1`)).rejects.toThrow();
    }
    await expect(cambia(appPool, `delete from registro.lotes_de_pago where id = $1`)).rejects.toThrow();
  });
});

describe('el modo de un solo usuario y las carreras', () => {
  it('con el modo de un solo usuario, la misma persona programa, aprueba, arma y paga; el tope se cumple igual', async () => {
    const solo = await crearEquipo(app, 'Lotes un solo usuario');
    const prov = await proveedorDe(solo.dueno, 'Papelera Lima');
    const cta = await cuentaVerificada(solo.dueno, solo.beto, prov);
    const cajaSolo = await cajaDe(solo.dueno);
    await confirmando(solo.dueno, 'pagos_config_cambiar', { unSoloUsuario: true, confirmaModoDeUnSoloUsuario: true, motivo: 'Somos una sola persona' });
    const p = await pagoAprobado({ proveedor: prov, cuenta: cta }, solo.dueno, solo.dueno, 20_000);
    const { lote } = await armar(solo.dueno, [p.id], { cuentaId: cajaSolo });
    const r = await solo.dueno.herramienta('pago_marcar_pagado', { id: p.id, numeroDeOperacion: 'OP-SOLO' });
    expect(r.cuerpo.ok, JSON.stringify(r.cuerpo)).toBe(true);
    expect(r.cuerpo.datos.lote).toMatchObject({ id: lote.id, estado: 'cerrado' });
    expect(r.cuerpo.datos.deuda.estado).toBe('pagada');
  });

  it('dos personas que pagan el mismo pago a la vez: uno paga y el otro recibe conflicto; la deuda se abona una sola vez', async () => {
    const p = await aprobado(34_000);
    await armar(E.carla, [p.id]);
    const [a, b] = await Promise.all([pagar(E.dueno, p.id, {}, 'carrera-1'), pagar(E.carla, p.id, {}, 'carrera-2')]);
    expect([a.cuerpo.ok, b.cuerpo.ok].filter(Boolean)).toHaveLength(1);
    expect(codigoDe(a.cuerpo.ok ? b : a)).toBe('conflicto');
    expect((await datosDe(E.lector, 'deuda_ver', { id: p.deudaId })).abonadoCentimos).toBe(34_000);
  });

  it('dos lotes armados a la vez con el mismo pago: solo uno se arma', async () => {
    const p = await aprobado(35_000);
    const [a, b] = await Promise.all([E.carla.herramienta('lote_armar', { pagoIds: [p.id] }), E.beto.herramienta('lote_armar', { pagoIds: [p.id] })]);
    expect([a.cuerpo.ok, b.cuerpo.ok].filter(Boolean)).toHaveLength(1);
    expect((await datosDe(E.lector, 'lotes_listar', { limite: 100 })).items.filter((l: any) => l.totalCentimos === 35_000)).toHaveLength(1);
  });
});
