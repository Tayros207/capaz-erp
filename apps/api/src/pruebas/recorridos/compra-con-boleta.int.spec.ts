import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { abrirSesion, activarModulo, crearEmpresa, type Sesion } from '../../core/herramientas/http-de-pruebas.js';
import { hoyEnZona } from '../../core/empresas/hoy.js';
import { levantarApp, type AppDePruebas } from '../app-de-pruebas.js';

// De punta a punta: se anota una boleta de compra, lo comprado entra al almacén con su costo y se anota el pago. Repetir cualquier
// paso no duplica nada, y corregir la boleta no suelta sus enlaces.

const HOY = hoyEnZona('America/Lima').dia;
let app: AppDePruebas;
let s: Sesion;
let ajena: Sesion;
let proveedor: string;
let articulo: string;

const codigo = (r: any): string | undefined => r.cuerpo?.error?.codigo;
async function datos(nombre: string, args: unknown = {}, sesion: Sesion = s): Promise<any> {
  const r = await sesion.herramienta(nombre, args);
  if (!r.cuerpo?.ok) throw new Error(`«${nombre}» respondió ${r.estado}: ${JSON.stringify(r.cuerpo)}`);
  return r.cuerpo.datos;
}
async function confirmar(nombre: string, args: unknown): Promise<any> {
  const pide = await s.herramienta(nombre, args);
  return s.herramienta(nombre, args, { confirmacion: (pide.cuerpo as any).requiereConfirmacion.token });
}
const boleta = (numero: string, extra: Record<string, unknown> = {}) => ({ sentido: 'compra', tipo: '03', serie: 'B001', numero, fechaEmision: HOY, baseCentimos: 11_800, igvCentimos: 0, contactoId: proveedor, conRucDelComprador: true, ...extra });
const anotar = (numero: string, extra: Record<string, unknown> = {}) => datos('comprobante_registrar', boleta(numero, extra));
const egreso = (primeroId: string, extra: Record<string, unknown> = {}) => ({ tipo: 'egreso', montoCentimos: 11_800, contactoId: proveedor, medioDePago: 'efectivo', descripcion: 'Boleta B001', origenRef: `comprobante:${primeroId}`, ...extra });
const deuda = (primeroId: string) => ({ tipo: 'por_pagar', contactoId: proveedor, concepto: 'Boleta B001', totalCentimos: 11_800, origenTipo: 'comprobante', origenId: primeroId });
const entrada = (primeroId: string) => ({ origenTipo: 'comprobante', origenId: primeroId, motivo: 'Boleta B001', lineas: [{ articuloId: articulo, cantidadMilesimas: 10_000, costoUnitarioMilesimas: 11_800 }] });
const enlaces = (id: string) => datos('comprobante_enlaces_ver', { id });
const existencia = async () => (await datos('articulo_ver', { id: articulo })).existencias.reduce((t: number, e: any) => t + e.cantidadMilesimas, 0);

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  [s, ajena] = (await Promise.all(['Dueña', 'Otra'].map((n) => abrirSesion(app, n)))) as [Sesion, Sesion];
  const empresa = await crearEmpresa(s, 'Imprenta de la boleta');
  await crearEmpresa(ajena, 'Otra imprenta');
  for (const modulo of ['registro', 'insumos']) await activarModulo(empresa, modulo);
  await datos('registro_iniciar');
  proveedor = (await datos('clientes_crear', { nombre: 'Bodega Rosita', tipo: 'proveedor' })).id;
  const productoId = (await datos('productos_crear', { nombre: 'Papel bond A4', unidad: 'paquete' })).id;
  articulo = (await datos('articulo_activar', { productoId })).id;
});
afterAll(async () => {
  await app.cerrar();
});

describe('una boleta de compra al contado', () => {
  let id: string;

  it('nace sin pago ni entrada', async () => {
    id = (await anotar('1')).id;
    expect(await enlaces(id)).toEqual({ comprobanteId: id, primeroId: id, pago: null });
    expect((await datos('existencias_movimientos_listar', { origenTipo: 'comprobante', origenId: id })).items).toEqual([]);
  });

  it('lo comprado entra al almacén con su costo, y repetirlo no suma dos veces', async () => {
    expect(await datos('existencias_recibir', entrada(id))).toMatchObject({ repetida: false, movimientos: [{ costoUnitarioMilesimas: 11_800, origenTipo: 'comprobante', origenId: id }] });
    expect(await datos('existencias_recibir', entrada(id))).toMatchObject({ repetida: true });
    expect(await existencia()).toBe(10_000);
    expect((await datos('existencias_movimientos_listar', { origenTipo: 'comprobante', origenId: id })).items).toHaveLength(1);
    expect(codigo(await s.herramienta('existencias_movimientos_listar', { origenTipo: 'comprobante' }))).toBe('argumentos_invalidos');
  });

  it('el pago queda enlazado, y ni otro egreso ni una deuda la pagan de nuevo', async () => {
    const m = await datos('movimiento_registrar', egreso(id));
    expect(m.corregible).toBe(true);
    expect((await enlaces(id)).pago).toMatchObject({ clase: 'egreso', id: m.id, montoCentimos: 11_800, saldoCentimos: 0 });
    expect(codigo(await s.herramienta('movimiento_registrar', egreso(id)))).toBe('conflicto');
    expect(codigo(await s.herramienta('deuda_crear', deuda(id)))).toBe('conflicto');
    expect(codigo(await s.herramienta('deuda_crear_con_adelanto', { ...deuda(id), adelantoCentimos: 1_000, medioDePago: 'efectivo' }))).toBe('conflicto');
  });

  it('corregir la boleta y el egreso conserva los enlaces', async () => {
    const corregida = await datos('comprobante_corregir', { id, comprobante: boleta('2') });
    const { pago } = await enlaces(corregida.id);
    const r = await confirmar('movimiento_corregir', { id: pago.id, montoCentimos: 12_000 });
    const nuevo = r.cuerpo.datos.nuevo.id;
    expect(await enlaces(corregida.id)).toMatchObject({ primeroId: id, pago: { id: nuevo, montoCentimos: 12_000 } });
    expect(codigo(await s.herramienta('movimiento_registrar', egreso(id)))).toBe('conflicto');
    id = corregida.id;
  });

  it('anular la boleta avisa que su pago sigue vivo', async () => {
    const r = await s.herramienta('comprobante_anular', { id, motivo: 'La compra no existió' });
    expect((r.cuerpo as any).avisos.map((a: any) => a.codigo)).toEqual(['pago_sigue_vivo']);
  });
});

describe('una boleta de compra al crédito', () => {
  it('la deuda entra en Pagos y no se duplica', async () => {
    const { id } = await anotar('10');
    const d = await datos('deuda_crear', deuda(id));
    expect((await enlaces(id)).pago).toMatchObject({ clase: 'deuda', id: d.id, saldoCentimos: 11_800 });
    expect(codigo(await s.herramienta('deuda_crear', deuda(id)))).toBe('conflicto');
    expect(codigo(await s.herramienta('movimiento_registrar', egreso(id)))).toBe('conflicto');
    expect((await datos('deudas_listar', { tipo: 'por_pagar', origenTipo: 'comprobante', origenId: id })).items).toHaveLength(1);
  });

  it('dos pagos a la vez de la misma compra: solo uno queda', async () => {
    const { id } = await anotar('11');
    const r = await Promise.all([s.herramienta('movimiento_registrar', egreso(id)), s.herramienta('deuda_crear', deuda(id)), s.herramienta('movimiento_registrar', egreso(id))]);
    expect(r.filter((x) => (x.cuerpo as any).ok)).toHaveLength(1);
  });
});

describe('lo que no se puede enlazar', () => {
  it('una venta, un ingreso, una compra que no existe y la de otra empresa', async () => {
    const venta = await datos('comprobante_registrar', { sentido: 'venta', tipo: '03', serie: 'B002', numero: '1', fechaEmision: HOY, baseCentimos: 10_000, igvCentimos: 1_800 });
    const { id } = await anotar('20');
    expect(codigo(await s.herramienta('movimiento_registrar', egreso(venta.id)))).toBe('argumentos_invalidos');
    expect(codigo(await s.herramienta('comprobante_enlaces_ver', { id: venta.id }))).toBe('argumentos_invalidos');
    expect(codigo(await s.herramienta('movimiento_registrar', { ...egreso(id), tipo: 'ingreso' }))).toBe('argumentos_invalidos');
    expect(codigo(await s.herramienta('movimiento_registrar', egreso('0192f0c4-7b1e-7000-8000-000000000001')))).toBe('no_encontrado');
    expect(codigo(await s.herramienta('movimiento_registrar', { ...egreso(id), origenRef: 'comprobante:cualquiera' }))).toBe('no_encontrado');
    expect(codigo(await ajena.herramienta('comprobante_enlaces_ver', { id }))).toBe('no_encontrado');
  });

  it('restaurar un egreso anulado no paga dos veces la compra', async () => {
    const { id } = await anotar('21');
    const m = await datos('movimiento_registrar', egreso(id));
    await confirmar('movimiento_anular', { id: m.id, motivo: 'Fue al crédito' });
    await datos('deuda_crear', deuda(id));
    expect(codigo(await s.herramienta('movimiento_restaurar', { id: m.id }))).toBe('conflicto');
  });

  it('en efectivo desde S/ 2,000 se guarda y se avisa', async () => {
    const { id } = await anotar('22', { baseCentimos: 200_000 });
    const r = await s.herramienta('movimiento_registrar', egreso(id, { montoCentimos: 200_000 }));
    expect((r.cuerpo as any).avisos.map((a: any) => a.codigo)).toContain('pago_sin_bancarizar');
  });
});
