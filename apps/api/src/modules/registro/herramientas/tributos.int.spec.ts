import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POLITICA_FISCAL_POR_DEFECTO } from '@capaz/shared';
import { abrirSesion, activarModulo, agregarMiembro, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { codigoDe, confirmando, datosDe, HOY } from './pruebas-de-registro.js';

// Los tributos estimados por HTTP real: sin ventas no hay cifra, con ellas sí, y cada quien ve solo lo que su acceso permite.

let app: AppDePruebas;
let dueno: Sesion;
let propios: Sesion; // Finanzas con alcance «propios»
let sinPedidos: Sesion; // Finanzas completo, sin Pedidos ni Compras
let ajena: Sesion;
let cliente: string;

/** RUC válido (dígito verificador correcto) terminado en 1. */
const RUC_EN_1 = '20600000021';
const MES = HOY.dia.slice(0, 7);
const estimar = (s: Sesion = dueno, args: Record<string, unknown> = {}) => datosDe(s, 'tributos_estimar', args);
const comprobante = (extra: Record<string, unknown> = {}) => ({ sentido: 'venta', tipo: '01', serie: 'F001', numero: '1', fechaEmision: HOY.dia, baseCentimos: 1_000_000, igvCentimos: 180_000, contactoId: cliente, ...extra });

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  [dueno, propios, sinPedidos, ajena] = (await Promise.all(['Dueña', 'Vendedora', 'Contadora', 'Otra'].map((n) => abrirSesion(app, n)))) as [Sesion, Sesion, Sesion, Sesion];
  const A = await crearEmpresa(dueno, 'Tributos');
  await crearEmpresa(ajena, 'Otra empresa');
  await datosDe(dueno, 'registro_iniciar');
  for (const m of ['insumos', 'compras', 'ordenes']) await activarModulo(A, m);
  await agregarMiembro(app, A, propios, { modulo: 'registro', nivel: 'completo', alcance: 'propios' });
  await agregarMiembro(app, A, sinPedidos, { modulo: 'registro', nivel: 'completo', alcance: 'todos' });
  cliente = (await datosDe(dueno, 'clientes_crear', { nombre: 'Cliente SAC', tipo: 'ambos', documentoTipo: 'ruc', documentoNumero: '20100070970' })).id;
});
afterAll(async () => {
  await app.cerrar();
});

describe('tributos_estimar', () => {
  it('sin ventas anotadas responde «incompleto» y ninguna cifra', async () => {
    const r = await estimar();
    expect(r).toMatchObject({ mes: MES, estimado: true, estado: 'incompleto', cifra: null, enCurso: true, regimenConfirmado: false, compras: 'incluidas' });
    expect(r.completitud.falta.join(' ')).toContain('No hay ninguna venta anotada');
  });

  it('con la venta y la factura de Compras da la cifra; la boleta no descuenta IGV', async () => {
    await datosDe(dueno, 'comprobante_registrar', comprobante());
    await datosDe(dueno, 'factura_registrar', { proveedorId: cliente, serie: 'E001', numero: '7', fecha: HOY.dia, subtotalCentimos: 100_000, igvCentimos: 18_000 });
    await datosDe(dueno, 'factura_registrar', { proveedorId: cliente, serie: 'B001', numero: '8', fecha: HOY.dia, subtotalCentimos: 10_000, igvCentimos: 1_800 });
    const r = await estimar();
    expect(r).toMatchObject({ estado: 'estimado', cifra: { igvDeVentasCentimos: 180_000, igvDeComprasCentimos: 18_000, igvPorPagarCentimos: 162_000, pagoACuentaCentimos: 10_000, totalAPagarCentimos: 172_000 } });
    expect(r.sello).toContain('Estimado');
    expect((await estimar(dueno, { mes: MES, saldoAFavorCentimos: 200_000 })).cifra).toMatchObject({ igvPorPagarCentimos: 0, saldoAFavorSiguienteCentimos: 38_000 });
  });

  it('sin acceso a Compras ni a Pedidos lo dice: no calla una cuenta que se queda corta', async () => {
    const r = await estimar(sinPedidos);
    expect(r).toMatchObject({ compras: 'sin_acceso', completitud: { pedidosSinComprobante: null } });
    expect(r.avisos.join(' ')).toMatch(/registradas en Compras/);
    expect(r.avisos.join(' ')).toMatch(/No puedes ver los pedidos/);
  });

  it('un pedido confirmado sin comprobante vuelve a dejar el mes incompleto', async () => {
    const pedido = await datosDe(dueno, 'pedido_crear', { clienteId: cliente, lineas: [{ descripcion: 'Volantes', cantidadMilesimas: 1000, precioUnitarioMilesimas: 118_000 }] });
    const { respuesta } = await confirmando(dueno, 'pedido_confirmar', { id: pedido.id });
    expect(respuesta.cuerpo.ok).toBe(true);
    expect(await estimar()).toMatchObject({ estado: 'incompleto', cifra: null, completitud: { pedidosSinComprobante: 1, sinComprobanteCentimos: 11_800 } });
    await datosDe(dueno, 'comprobante_registrar', comprobante({ numero: '2', baseCentimos: 10_000, igvCentimos: 1_800, origenTipo: 'pedido', origenId: pedido.id }));
    expect(await estimar()).toMatchObject({ estado: 'estimado', completitud: { pedidosSinComprobante: 0 } });
  });

  it('con alcance «propios» no se entrega; otra empresa no ve nada de esta', async () => {
    for (const h of ['tributos_estimar', 'tributos_acumulado']) expect(codigoDe(await propios.herramienta(h, {})), h).toBe('sin_permiso');
    expect(await estimar(ajena)).toMatchObject({ estado: 'incompleto', completitud: { ventasAnotadas: 0, comprasAnotadas: 0 } });
    expect((await datosDe(ajena, 'tributos_acumulado')).ingresosCentimos).toBe(0);
  });
});

describe('los avisos de tributos en registro_pendientes', () => {
  const avisos = async (s: Sesion, fecha: string) => (await datosDe(s, 'registro_pendientes', { fecha })).tarjetas.filter((t: any) => t.grupo === 'tributo');

  it('a 5 días del vencimiento avisa con la fecha del RUC terminado en 1; sin el cronograma de 2027, lo dice', async () => {
    const { respuesta } = await confirmando(dueno, 'empresa_actualizar_configuracion', { razonSocial: 'Tributos SAC', ruc: RUC_EN_1 });
    expect(respuesta.cuerpo.ok).toBe(true);
    const r = await avisos(dueno, '2026-12-13');
    expect(r.find((t: any) => t.clave === 'tributo:vence:2026-11')).toMatchObject({ titulo: 'Tu declaración de noviembre vence en 5 días', entidad: { tipo: 'tributo', id: 'mes:2026-11' } });
    expect((await avisos(dueno, '2027-02-10')).map((t: any) => t.titulo)).toContain('Falta cargar el cronograma 2027 de SUNAT');
  });

  it('un pago grande en efectivo de una compra y una deuda con detracción se avisan; un gasto cualquiera, no', async () => {
    const taller = (await datosDe(dueno, 'clientes_crear', { nombre: 'Taller Troquel', tipo: 'proveedor' })).id;
    await datosDe(dueno, 'clientes_comercial_guardar', { clienteId: taller, sujetoDetraccion: true });
    const compra = await datosDe(dueno, 'comprobante_registrar', comprobante({ sentido: 'compra', serie: 'E009', numero: '1', contactoId: taller, baseCentimos: 200_000, igvCentimos: 36_000 }));
    const egreso = { tipo: 'egreso', montoCentimos: 236_000, medioDePago: 'efectivo', fecha: HOY.dia };
    await datosDe(dueno, 'movimiento_registrar', { ...egreso, descripcion: 'Retiro' });
    const pago = await datosDe(dueno, 'movimiento_registrar', { ...egreso, contactoId: taller, origenRef: `comprobante:${compra.primeroId}` });
    await datosDe(dueno, 'deuda_crear', { tipo: 'por_pagar', contactoId: taller, concepto: 'Troquelado', totalCentimos: 80_000 });
    const claves = (await avisos(dueno, HOY.dia)).map((t: any) => t.clave);
    expect(claves.filter((c: string) => c.startsWith('tributo:efectivo'))).toEqual([`tributo:efectivo:${pago.id}`]);
    expect(claves.filter((c: string) => c.startsWith('tributo:detraccion'))).toHaveLength(1);
  });

  it('no salen a quien solo ve lo suyo ni a la empresa que no anota comprobantes', async () => {
    expect(await avisos(propios, '2026-12-13')).toEqual([]);
    expect(await avisos(ajena, '2026-12-13')).toEqual([]);
  });
});

describe('tributos_acumulado', () => {
  it('suma el año contra los topes del régimen y dice qué meses no tienen ventas', async () => {
    const r = await datosDe(dueno, 'tributos_acumulado');
    expect(r).toMatchObject({ anio: HOY.anio, regimen: 'rmt', ingresosCentimos: 1_010_000, topeDeCompras: null });
    expect(r.tope300Uit.topeCentimos).toBeGreaterThan(0);
    // Solo el mes en curso tiene ventas: los anteriores del año, si los hay, faltan.
    expect(r.mesesSinVentas).toHaveLength(Number(MES.slice(5)) - 1);
    expect(r.esMinimo).toBe(r.mesesSinVentas.length > 0);
  });

  it('con régimen de cuota fija no hay cifra por pagar y el tope es otro', async () => {
    await datosDe(dueno, 'politica_fiscal_guardar', { ...POLITICA_FISCAL_POR_DEFECTO, regimen: 'nrus' });
    expect(await estimar()).toMatchObject({ estado: 'no_calcula', cifra: null, regimenConfirmado: true });
    expect(await datosDe(dueno, 'tributos_acumulado')).toMatchObject({ topeDeIngresos: { topeCentimos: 9_600_000 }, tope300Uit: null });
  });
});
