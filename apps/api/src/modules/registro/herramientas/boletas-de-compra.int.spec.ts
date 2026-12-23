import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { abrirSesion, activarModulo, agregarMiembro, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { codigoDe, datosDe } from './pruebas-de-registro.js';

// Boletas de compra por HTTP real: qué se guarda, cuáles sustentan gasto, y que las de Compras cuentan sin duplicarse.

let app: AppDePruebas;
let dueno: Sesion;
let propios: Sesion; // Finanzas con alcance «propios»
let sinCompras: Sesion; // Finanzas completo, sin Compras
let ajena: Sesion;
let rus: string;
let tienda: string;

const boleta = (extra: Record<string, unknown> = {}) => ({ sentido: 'compra', tipo: '03', serie: 'B001', numero: '1', fechaEmision: '2026-12-10', baseCentimos: 10_000, igvCentimos: 0, contactoId: rus, ...extra });
const resumen = (s: Sesion = dueno) => datosDe(s, 'boletas_de_compra_resumen', { anio: 2026 });

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  [dueno, propios, sinCompras, ajena] = (await Promise.all(['Dueña', 'Vendedora', 'Contadora', 'Otra'].map((n) => abrirSesion(app, n)))) as [Sesion, Sesion, Sesion, Sesion];
  const A = await crearEmpresa(dueno, 'Boletas');
  await crearEmpresa(ajena, 'Otra empresa');
  await activarModulo(A, 'insumos');
  await activarModulo(A, 'compras');
  await agregarMiembro(app, A, propios, { modulo: 'registro', nivel: 'completo', alcance: 'propios' });
  await agregarMiembro(app, A, sinCompras, { modulo: 'registro', nivel: 'completo', alcance: 'todos' });
  rus = (await datosDe(dueno, 'clientes_crear', { nombre: 'Bodega Rosita', tipo: 'proveedor' })).id;
  tienda = (await datosDe(dueno, 'clientes_crear', { nombre: 'Tienda Grande', tipo: 'proveedor' })).id;
  expect(await datosDe(dueno, 'clientes_comercial_guardar', { clienteId: rus, esNuevoRus: true })).toMatchObject({ esNuevoRus: true });
});
afterAll(async () => {
  await app.cerrar();
});

describe('la boleta de compra', () => {
  it('guarda si salió con el RUC de la empresa y si el proveedor es del Nuevo RUS; en una venta no se pregunta', async () => {
    expect(await datosDe(dueno, 'comprobante_registrar', boleta({ conRucDelComprador: true }))).toMatchObject({ tipo: '03', conRucDelComprador: true, contactoEsNuevoRus: true });
    expect(await datosDe(dueno, 'comprobante_registrar', boleta({ numero: '2' }))).toMatchObject({ conRucDelComprador: null });
    expect(codigoDe(await dueno.herramienta('comprobante_registrar', { ...boleta({ numero: '3' }), sentido: 'venta', conRucDelComprador: true }))).toBe('argumentos_invalidos');
  });

  it('corregirla conserva el primero de la cadena: sus enlaces no se pierden', async () => {
    const c = await datosDe(dueno, 'comprobante_registrar', boleta({ numero: '4', contactoId: tienda }));
    expect(c.primeroId).toBe(c.id);
    const c2 = await datosDe(dueno, 'comprobante_corregir', { id: c.id, comprobante: boleta({ numero: '5', contactoId: tienda, conRucDelComprador: false }) });
    const c3 = await datosDe(dueno, 'comprobante_corregir', { id: c2.id, comprobante: boleta({ numero: '6', contactoId: tienda, conRucDelComprador: true }) });
    expect(c3.id).not.toBe(c.id);
    expect([c2.primeroId, c3.primeroId]).toEqual([c.id, c.id]);
  });

  it('dos boletas sin proveedor con el mismo número se explican en vez de decir «anúlalo»', async () => {
    const sinProveedor = { ...boleta({ serie: 'B900', numero: '9' }), contactoId: undefined };
    await datosDe(dueno, 'comprobante_registrar', sinProveedor);
    const r = await dueno.herramienta('comprobante_registrar', sinProveedor);
    expect(codigoDe(r)).toBe('conflicto');
    expect(r.cuerpo.error.mensaje).toMatch(/elige el proveedor/);
  });
});

describe('boletas_de_compra_resumen', () => {
  it('suma las de Comprobantes y las de Compras una sola vez, y separa las que sirven', async () => {
    const antes = await resumen();
    expect(antes).toMatchObject({ anio: 2026, estimado: true, compras: 'incluidas', regimenConfirmado: false, sustentan: { cantidad: 1, totalCentimos: 10_000 } });
    await datosDe(dueno, 'factura_registrar', { proveedorId: rus, serie: 'B001', numero: '50', fecha: '2026-12-11', subtotalCentimos: 2_000, conRucDelComprador: true });
    await datosDe(dueno, 'factura_registrar', { proveedorId: tienda, serie: 'F001', numero: '51', fecha: '2026-12-11', subtotalCentimos: 1_000_000, igvCentimos: 180_000 });
    // La misma boleta en los dos lados cuenta una vez.
    await datosDe(dueno, 'factura_registrar', { proveedorId: rus, serie: 'B001', numero: '0001', fecha: '2026-12-10', subtotalCentimos: 10_000, conRucDelComprador: true });
    const r = await resumen();
    expect(r.cantidad).toBe(antes.cantidad + 1);
    expect(r).toMatchObject({ sustentan: { cantidad: 2, totalCentimos: 12_000 }, baseDelTopeCentimos: 1_000_000, topeCentimos: 60_000, quedaCentimos: 48_000 });
  });

  it('sin acceso a Compras lo dice; con alcance «propios» no se entrega; otra empresa no ve nada', async () => {
    const r = await resumen(sinCompras);
    expect(r.compras).toBe('sin_acceso');
    expect(r.avisos.join(' ')).toMatch(/no tienes acceso/);
    expect(codigoDe(await propios.herramienta('boletas_de_compra_resumen', {}))).toBe('sin_permiso');
    expect(await resumen(ajena)).toMatchObject({ cantidad: 0, compras: 'sin_modulo' });
  });
});
