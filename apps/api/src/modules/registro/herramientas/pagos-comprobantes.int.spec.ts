import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type pg from 'pg';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirPool, comoEmpresa } from '../../../pruebas/base-de-pruebas.js';
import { asegurarClaveDeCifrado } from '../../../pruebas/clave-de-cifrado.js';
import { archivoDe, BYTES_PDF, BYTES_PNG, PDF, PNG, pagoAprobado } from './pruebas-de-lotes.js';
import { crearEquipo, cuentaVerificada, deudaPorPagar, eventosDePagos, proveedorDe, type Equipo } from './pruebas-de-pagos.js';
import { codigoDe, datosDe } from './pruebas-de-registro.js';

// Comprobantes de un pago: formatos, tamaño, quién ve el archivo y que no se editen ni se borren.

let app: AppDePruebas;
let appPool: pg.Pool;
let ownerPool: pg.Pool;
let E: Equipo;
let proveedor: string;
let cuenta: string;

const subir = (s: Equipo['dueno'], pagoId: string, extra: Record<string, unknown>) => s.herramienta('pago_comprobante_subir', { pagoId, tipo: 'factura', ...extra });
const GRANDE = `data:image/png;base64,${'A'.repeat(150_000 - 'data:image/png;base64,'.length + 4)}`;

beforeAll(async () => {
  asegurarClaveDeCifrado();
  app = await levantarApp({ alta: 'abierta' });
  appPool = abrirPool('app');
  ownerPool = abrirPool('owner');
  E = await crearEquipo(app, 'Comprobantes A');
  proveedor = await proveedorDe(E.dueno, 'Papelera Lima');
  cuenta = await cuentaVerificada(E.dueno, E.beto, proveedor);
});
afterAll(async () => {
  await app.cerrar();
  await Promise.all([appPool.end(), ownerPool.end()]);
});

describe('subir comprobantes', () => {
  it('acepta el número solo, el archivo solo o los dos, y deja un hecho por cada uno', async () => {
    const p = await pagoAprobado({ proveedor, cuenta }, E.dueno, E.beto, 10_000);
    const soloNumero = await datosDe(E.carla, 'pago_comprobante_subir', { pagoId: p.id, tipo: 'factura', numeroDeOperacion: 'F001-00458' });
    expect(soloNumero).toMatchObject({ tipo: 'factura', numeroDeOperacion: 'F001-00458', archivoNombre: null, archivoTipo: null, archivoDataUrl: null, subidoPor: E.carla.usuarioId });
    const soloArchivo = await datosDe(E.carla, 'pago_comprobante_subir', { pagoId: p.id, tipo: 'comprobante', archivo: PNG });
    expect(soloArchivo).toMatchObject({ tipo: 'comprobante', numeroDeOperacion: null, archivoNombre: 'voucher.png', archivoTipo: 'image/png', archivoCaracteres: PNG.dataUrl.length, archivoDataUrl: null });
    const pdf = await datosDe(E.carla, 'pago_comprobante_subir', { pagoId: p.id, tipo: 'factura', numeroDeOperacion: 'F001-00459', archivo: PDF });
    expect(pdf.archivoTipo).toBe('application/pdf');
    const acciones = (await eventosDePagos(appPool, E.empresa, `pago_id = $1`, [p.id])).map((e) => e.accion);
    expect(acciones).toEqual(['programado', 'aprobado', 'comprobante', 'comprobante', 'comprobante']);
    // Los hechos no llevan el archivo.
    expect(JSON.stringify(await eventosDePagos(appPool, E.empresa))).not.toContain('base64');
  });

  it('rechaza lo que no trae número ni archivo, un tipo inventado y un número vacío o demasiado largo', async () => {
    const p = await pagoAprobado({ proveedor, cuenta }, E.dueno, E.beto, 10_100);
    expect(codigoDe(await subir(E.carla, p.id, {}))).toBe('argumentos_invalidos');
    expect(codigoDe(await E.carla.herramienta('pago_comprobante_subir', { pagoId: p.id, tipo: 'recibo', numeroDeOperacion: 'x' }))).toBe('argumentos_invalidos');
    expect(codigoDe(await subir(E.carla, p.id, { numeroDeOperacion: '' }))).toBe('argumentos_invalidos');
    expect(codigoDe(await subir(E.carla, p.id, { numeroDeOperacion: 'x'.repeat(61) }))).toBe('argumentos_invalidos');
  });

  it('rechaza formatos inválidos: SVG, GIF, HTML, direcciones externas, base 64 roto y archivos que mienten', async () => {
    const p = await pagoAprobado({ proveedor, cuenta }, E.dueno, E.beto, 10_200);
    const malos: Array<[string, unknown]> = [
      ['svg', archivoDe('image/svg+xml', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'x.svg')],
      ['gif', archivoDe('image/gif', Buffer.from('GIF89a'), 'x.gif')],
      ['html', archivoDe('text/html', Buffer.from('<b>hola</b>'), 'x.html')],
      ['externa', { nombre: 'x.png', dataUrl: 'https://malo.pe/voucher.png' }],
      ['sin prefijo', { nombre: 'x.png', dataUrl: BYTES_PNG.toString('base64') }],
      ['base64 roto', { nombre: 'x.png', dataUrl: 'data:image/png;base64,@@@@' }],
      ['relleno malo', { nombre: 'x.png', dataUrl: 'data:image/png;base64,iVBOR' }],
      ['png que es pdf', archivoDe('image/png', BYTES_PDF, 'x.png')],
      ['pdf que es texto', archivoDe('application/pdf', Buffer.from('hola mundo'), 'x.pdf')],
      ['sin nombre', { nombre: '', dataUrl: PNG.dataUrl }],
      ['nombre largo', { nombre: 'n'.repeat(121), dataUrl: PNG.dataUrl }],
    ];
    for (const [que, archivo] of malos) expect(codigoDe(await subir(E.carla, p.id, { archivo })), que).toBe('argumentos_invalidos');
    expect(await comoEmpresa(appPool, E.empresa, async (c) => (await c.query(`select 1 from registro.pago_comprobantes where pago_id = $1`, [p.id])).rowCount)).toBe(0);
  });

  it('rechaza el archivo que pasa de 150 000 caracteres y admite el que llega justo', async () => {
    const p = await pagoAprobado({ proveedor, cuenta }, E.dueno, E.beto, 10_300);
    expect(GRANDE.length).toBeGreaterThan(150_000);
    const r = await subir(E.carla, p.id, { archivo: { nombre: 'grande.png', dataUrl: GRANDE } });
    expect(codigoDe(r)).toBe('argumentos_invalidos');
    expect(r.cuerpo.error.mensaje).toContain('demasiado grande');
    const justo = archivoDe('application/pdf', Buffer.concat([BYTES_PDF, Buffer.alloc(112_000)]), 'justo.pdf');
    expect(justo.dataUrl.length).toBeLessThanOrEqual(150_000);
    expect((await datosDe(E.carla, 'pago_comprobante_subir', { pagoId: p.id, tipo: 'factura', archivo: justo })).archivoCaracteres).toBe(justo.dataUrl.length);
  });

  it('un pago anulado o rechazado no recibe comprobantes; quien solo lee no sube nada', async () => {
    const deuda = await deudaPorPagar(E.dueno, proveedor, 10_400);
    const p = (await datosDe(E.dueno, 'pago_programar', { deudaId: deuda.id, confirmarDuplicado: true })).pago;
    await datosDe(E.dueno, 'pago_anular', { id: p.id, motivo: 'Se anotó dos veces' });
    expect(codigoDe(await subir(E.carla, p.id, { numeroDeOperacion: 'x' }))).toBe('conflicto');
    expect(codigoDe(await subir(E.lector, p.id, { numeroDeOperacion: 'x' }))).toBe('modulo_solo_lectura');
    expect(codigoDe(await subir(E.carla, '0192f0c4-7b1e-7000-8000-00000000ffff', { numeroDeOperacion: 'x' }))).toBe('no_encontrado');
  });
});

describe('ver comprobantes', () => {
  it('quien solo lee ve los datos pero no el archivo; quien paga o aprueba lo ve completo', async () => {
    const p = await pagoAprobado({ proveedor, cuenta }, E.dueno, E.beto, 10_500);
    await datosDe(E.carla, 'pago_comprobante_subir', { pagoId: p.id, tipo: 'comprobante', numeroDeOperacion: 'OP-1', archivo: PNG });
    const lista = (await datosDe(E.lector, 'pago_comprobantes_ver', { pagoId: p.id })).items;
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({ numeroDeOperacion: 'OP-1', archivoNombre: 'voucher.png', archivoDataUrl: null });
    expect(codigoDe(await E.lector.herramienta('pago_comprobantes_ver', { pagoId: p.id, incluirArchivo: true }))).toBe('sin_permiso');
    const completo = (await datosDe(E.carla, 'pago_comprobantes_ver', { pagoId: p.id, incluirArchivo: true })).items[0];
    expect(completo.archivoDataUrl).toBe(PNG.dataUrl);
    expect((await datosDe(E.beto, 'pago_comprobantes_ver', { pagoId: p.id, incluirArchivo: true })).items[0].archivoDataUrl).toBe(PNG.dataUrl);
    expect(codigoDe(await E.lector.herramienta('pago_comprobantes_ver', { pagoId: '0192f0c4-7b1e-7000-8000-00000000ffff' }))).toBe('no_encontrado');
  });

  it('no se editan ni se borran, ni con acceso total a la base', async () => {
    const p = await pagoAprobado({ proveedor, cuenta }, E.dueno, E.beto, 10_600);
    await datosDe(E.carla, 'pago_comprobante_subir', { pagoId: p.id, tipo: 'factura', numeroDeOperacion: 'F-1' });
    const cambia = (pool: pg.Pool, sql: string) => comoEmpresa(pool, E.empresa, (c) => c.query(sql, [p.id]));
    for (const pool of [appPool, ownerPool]) {
      await expect(cambia(pool, `update registro.pago_comprobantes set numero_de_operacion = 'otro' where pago_id = $1`)).rejects.toThrow();
      await expect(cambia(pool, `delete from registro.pago_comprobantes where pago_id = $1`)).rejects.toThrow();
    }
    expect((await datosDe(E.lector, 'pago_comprobantes_ver', { pagoId: p.id })).items[0].numeroDeOperacion).toBe('F-1');
  });
});
