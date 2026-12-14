import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { abrirPool } from '../../../pruebas/base-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirSesion, crearEmpresa, type Sesion } from '../../herramientas/http-de-pruebas.js';
import { codigoDe, confirmando, datosDe } from '../../../modules/registro/herramientas/pruebas-de-registro.js';

// Precios de compra por proveedor (0050) por HTTP real: anotar, comparar, historial, anular y fusionar proveedores.

let app: AppDePruebas;
let auth: pg.Pool;
let dueno: Sesion;
let miembro: Sesion; // member de A: nivel lectura en el núcleo
let ajeno: Sesion; // owner de B
let papel: string;
let plastificado: string;
let andina: string;
let sol: string;

const anotar = (args: Record<string, unknown>, s: Sesion = dueno) => datosDe(s, 'precio_proveedor_anotar', args);
const listar = async (args: Record<string, unknown> = {}, s: Sesion = dueno) => (await datosDe(s, 'precios_proveedor_listar', args)).items as any[];
const nuevoProducto = async (nombre: string, unidad: string, tipo = 'producto') => (await datosDe(dueno, 'productos_crear', { nombre, unidad, tipo })).id as string;
const nuevoProveedor = async (nombre: string) => (await datosDe(dueno, 'clientes_crear', { nombre, tipo: 'proveedor' })).id as string;

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  auth = abrirPool('auth');
  [dueno, miembro, ajeno] = await Promise.all(['Dueña', 'Miembro', 'Ajena'].map((n) => abrirSesion(app, n)));
  const empresaA = await crearEmpresa(dueno, 'Empresa A precios');
  await crearEmpresa(ajeno, 'Empresa B precios');
  await auth.query('insert into auth.member (id, organization_id, user_id, role, created_at) values ($1, $2, $3, $4, now())', [randomUUID(), empresaA, miembro.usuarioId, 'member']);
  expect((await miembro.pedir('POST', '/api/auth/organization/set-active', { organizationId: empresaA })).estado).toBe(200);
  papel = await nuevoProducto('Papel couché 150 g 70 × 100', 'pliego');
  plastificado = await nuevoProducto('Plastificado mate', 'pliego', 'servicio');
  andina = await nuevoProveedor('Papelera Andina');
  sol = await nuevoProveedor('Distribuidora Sol');
  await datosDe(dueno, 'productos_unidad_guardar', { productoId: papel, unidad: 'resma', factorMilesimas: 500_000 });
});
afterAll(async () => {
  await app.cerrar();
  await auth.end();
});

describe('anotar y comparar', () => {
  it('toma de la ficha lo que trae la resma y calcula el precio por pliego', async () => {
    const r = await anotar({ productoId: papel, proveedorId: andina, precioMilesimas: 95_000, presentacion: 'Resma', codigoProveedor: ' CB-150 ', vigenteDesde: '2026-01-10' });
    expect(r).toMatchObject({ resultado: 'nuevo', presentacion: 'resma', contenidoMilesimas: 500_000, porUnidadDiezmilesimas: 1900, moneda: 'PEN', incluyeIgv: true, codigoProveedor: 'CB-150', estado: 'vigente', proveedorNombre: 'Papelera Andina', productoUnidad: 'pliego' });
  });

  it('con dos proveedores para el mismo papel sale primero el más barato por unidad', async () => {
    await anotar({ productoId: papel, proveedorId: sol, precioMilesimas: 22_000, presentacion: 'paquete', contenidoMilesimas: 125_000 });
    const items = await listar({ productoId: papel });
    expect(items.map((p) => [p.proveedorNombre, p.porUnidadDiezmilesimas])).toEqual([['Distribuidora Sol', 1760], ['Papelera Andina', 1900]]);
  });

  it('un servicio se anota por su unidad, sin presentación', async () => {
    const r = await anotar({ productoId: plastificado, proveedorId: sol, precioMilesimas: 120 });
    expect(r).toMatchObject({ presentacion: 'pliego', contenidoMilesimas: 1000, porUnidadDiezmilesimas: 1200, productoTipo: 'servicio' });
  });

  it('no adivina lo que trae una presentación ni acepta un precio en cero', async () => {
    expect(codigoDe(await dueno.herramienta('precio_proveedor_anotar', { productoId: papel, proveedorId: andina, precioMilesimas: 1000, presentacion: 'fardo' }))).toBe('argumentos_invalidos');
    expect(codigoDe(await dueno.herramienta('precio_proveedor_anotar', { productoId: papel, proveedorId: andina, precioMilesimas: 0 }))).toBe('argumentos_invalidos');
  });

  it('busca sin tildes por producto, proveedor y código', async () => {
    expect(await listar({ buscar: 'couche andina' })).toHaveLength(1);
    expect(await listar({ buscar: 'CB-150' })).toHaveLength(1);
    expect(await listar({ buscar: 'sol' })).toHaveLength(2);
    expect(await listar({ buscar: 'cartulina' })).toEqual([]);
    expect((await listar({ proveedorId: andina })).map((p) => p.productoId)).toEqual([papel]);
  });
});

describe('historial', () => {
  const deAndina = (items: any[]) => items.filter((p) => p.proveedorId === andina).map((p) => [p.vigenteDesde, p.precioMilesimas, p.estado]);

  it('un precio posterior deja el anterior como historial y uno futuro no rige todavía', async () => {
    await anotar({ productoId: papel, proveedorId: andina, precioMilesimas: 99_000, presentacion: 'resma', vigenteDesde: '2026-02-01' });
    await anotar({ productoId: papel, proveedorId: andina, precioMilesimas: 120_000, presentacion: 'resma', vigenteDesde: '2099-01-01' });
    expect(deAndina(await listar({ productoId: papel }))).toEqual(expect.arrayContaining([['2026-02-01', 99_000, 'vigente'], ['2099-01-01', 120_000, 'programado']]));
    expect(deAndina(await listar({ productoId: papel }))).toHaveLength(2);
    expect(deAndina(await listar({ productoId: papel, incluirHistorial: true }))).toContainEqual(['2026-01-10', 95_000, 'anterior']);
  });

  it('el mismo dato no se repite y el del mismo día se corrige', async () => {
    const args = { productoId: papel, proveedorId: andina, precioMilesimas: 99_000, presentacion: 'resma', vigenteDesde: '2026-02-01' };
    expect((await anotar(args)).resultado).toBe('sin_cambios');
    expect((await anotar({ ...args, precioMilesimas: 97_000 })).resultado).toBe('corregido');
    const historial = deAndina(await listar({ productoId: papel, incluirHistorial: true }));
    expect(historial).toEqual(expect.arrayContaining([['2026-02-01', 97_000, 'vigente'], ['2026-02-01', 99_000, 'anulado']]));
  });

  it('al anular el vigente vuelve a regir el anterior', async () => {
    const vigente = (await listar({ productoId: papel, proveedorId: andina })).find((p) => p.estado === 'vigente');
    expect((await datosDe(dueno, 'precio_proveedor_anular', { id: vigente.id })).estado).toBe('anulado');
    expect(deAndina(await listar({ productoId: papel }))).toContainEqual(['2026-01-10', 95_000, 'vigente']);
    expect((await datosDe(dueno, 'precio_proveedor_anular', { id: vigente.id })).estado).toBe('anulado');
  });
});

describe('permisos y aislamiento', () => {
  it('el lector consulta pero no anota ni anula', async () => {
    expect((await listar({}, miembro)).length).toBeGreaterThan(0);
    expect((await miembro.herramienta('precio_proveedor_anotar', { productoId: papel, proveedorId: andina, precioMilesimas: 1000 })).estado).toBe(403);
    expect((await miembro.herramienta('precio_proveedor_anular', { id: randomUUID() })).estado).toBe(403);
  });

  it('otra empresa no ve los precios ni puede anotar sobre datos ajenos', async () => {
    const [propio] = await listar({ productoId: papel });
    expect(await listar({}, ajeno)).toEqual([]);
    expect(codigoDe(await ajeno.herramienta('precio_proveedor_anotar', { productoId: papel, proveedorId: andina, precioMilesimas: 1000 }))).toBe('no_encontrado');
    expect(codigoDe(await ajeno.herramienta('precio_proveedor_anular', { id: propio.id }))).toBe('no_encontrado');
  });

  it('no se anota sobre un producto o un proveedor archivado', async () => {
    const viejo = await nuevoProducto('Cartulina descontinuada', 'pliego');
    await datosDe(dueno, 'productos_archivar', { id: viejo });
    expect(codigoDe(await dueno.herramienta('precio_proveedor_anotar', { productoId: viejo, proveedorId: andina, precioMilesimas: 1000 }))).toBe('conflicto');
    const cerrado = await nuevoProveedor('Proveedor cerrado');
    await datosDe(dueno, 'clientes_archivar', { id: cerrado });
    expect(codigoDe(await dueno.herramienta('precio_proveedor_anotar', { productoId: papel, proveedorId: cerrado, precioMilesimas: 1000 }))).toBe('conflicto');
  });
});

describe('fusionar proveedores repetidos', () => {
  it('los precios del repetido pasan al que se conserva, sin duplicar el del mismo día', async () => {
    const repetido = await nuevoProveedor('Distribuidora Sol SAC');
    const hoja = await nuevoProducto('Folcote calibre 12', 'pliego');
    await anotar({ productoId: hoja, proveedorId: sol, precioMilesimas: 800, vigenteDesde: '2026-03-01' });
    await anotar({ productoId: hoja, proveedorId: repetido, precioMilesimas: 900, vigenteDesde: '2026-03-01' });
    await anotar({ productoId: hoja, proveedorId: repetido, precioMilesimas: 700, vigenteDesde: '2026-01-01' });
    await confirmando(dueno, 'clientes_fusionar', { origenId: repetido, destinoId: sol });
    const items = await listar({ productoId: hoja, incluirHistorial: true });
    expect(items.every((p) => p.proveedorId === sol)).toBe(true);
    expect(items.map((p) => [p.precioMilesimas, p.estado] as const).sort((a, b) => a[0] - b[0])).toEqual([[700, 'anterior'], [800, 'vigente'], [900, 'anulado']]);
  });
});
