import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POLITICA_FISCAL_POR_DEFECTO } from '@capaz/shared';
import { abrirSesion, activarModulo, agregarMiembro, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { codigoDe, confirmando, datosDe, HOY } from './pruebas-de-registro.js';

// El análisis de tributos por HTTP real: los escenarios salen de comprobantes y pedidos de verdad, lo anotado da lo mismo que
// `tributos_estimar`, simular no guarda nada y cada quien ve solo lo que su acceso permite.

let app: AppDePruebas;
let dueno: Sesion;
let propios: Sesion;
let sinPedidos: Sesion;
let ajena: Sesion;
let cliente: string;
let pedido: string;

const MES = HOY.dia.slice(0, 7);
const analizar = (s: Sesion = dueno, args: Record<string, unknown> = {}) => datosDe(s, 'tributos_analizar', args);
const simular = (args: Record<string, unknown>) => datosDe(dueno, 'tributos_simular', args);
const de = (r: any, clave: string) => r.escenarios.find((x: any) => x.clave === clave);
const comprobante = (extra: Record<string, unknown> = {}) => ({ sentido: 'venta', tipo: '01', serie: 'F001', numero: '1', fechaEmision: HOY.dia, baseCentimos: 10_000, igvCentimos: 1_800, contactoId: cliente, ...extra });

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  [dueno, propios, sinPedidos, ajena] = (await Promise.all(['Dueña', 'Vendedora', 'Contadora', 'Otra'].map((n) => abrirSesion(app, n)))) as [Sesion, Sesion, Sesion, Sesion];
  const A = await crearEmpresa(dueno, 'Análisis');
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

describe('tributos_analizar', () => {
  it('sin nada anotado ningún escenario inventa una cifra', async () => {
    const r = await analizar();
    expect(r).toMatchObject({ mes: MES, principal: null, meses: [], dias: [] });
    expect(r.escenarios.map((x: any) => x.cifra)).toEqual([null, null, null]);
  });

  it('con un pedido sin comprobante, lo anotado sigue sin cifra y «si facturas todo» sí la da', async () => {
    pedido = (await datosDe(dueno, 'pedido_crear', { clienteId: cliente, lineas: [{ descripcion: 'Volantes', cantidadMilesimas: 1000, precioUnitarioMilesimas: 118_000 }] })).id;
    expect((await confirmando(dueno, 'pedido_confirmar', { id: pedido })).respuesta.cuerpo.ok).toBe(true);
    const r = await analizar(dueno, { conDias: true });
    expect(de(r, 'anotado')).toMatchObject({ rotulo: 'Estimado', cifra: null });
    expect(de(r, 'facturando_todo')).toMatchObject({ rotulo: 'Proyección', cifra: { igvPorPagarCentimos: 1_800, pagoACuentaCentimos: 100, totalAPagarCentimos: 1_900 } });
    expect(r).toMatchObject({ principal: 'facturando_todo', ventasConComprobantePorcentaje: 0 });
    expect(r.dias[Number(HOY.dia.slice(8)) - 1].vendidoCentimos).toBe(10_000);
    // Los dos primeros días del mes no hay con qué proyectar: lo dice.
    const cierre = de(r, 'proyeccion');
    if (cierre.cifra) expect(cierre.cifra.ingresosNetosCentimos).toBeGreaterThanOrEqual(10_000);
    else expect(cierre.motivo).toContain('muy pronto');
  });

  it('sin permiso para ver los pedidos lo dice en vez de callar', async () => {
    expect(de(await analizar(sinPedidos), 'facturando_todo')).toMatchObject({ cifra: null, motivo: expect.stringContaining('No puedes ver los pedidos') });
  });

  it('facturado el pedido, manda lo anotado y es lo mismo que estima «tributos_estimar»', async () => {
    await datosDe(dueno, 'comprobante_registrar', comprobante({ origenTipo: 'pedido', origenId: pedido }));
    const r = await analizar();
    expect(r).toMatchObject({ principal: 'anotado', ventasConComprobantePorcentaje: 100 });
    expect(r.estimacion).toEqual(await datosDe(dueno, 'tributos_estimar'));
    expect(de(r, 'anotado').cifra).toEqual(r.estimacion.cifra);
    expect(r.meses.at(-1)).toMatchObject({ mes: MES, ventasCentimos: 10_000, sinComprobanteCentimos: 0, anotado: { igvCentimos: 1_800, rentaCentimos: 100 } });
  });

  it('con alcance «propios» no se entrega, y otra empresa no ve nada de esta', async () => {
    for (const h of ['tributos_analizar', 'tributos_simular']) expect(codigoDe(await propios.herramienta(h, {})), h).toBe('sin_permiso');
    expect(await analizar(ajena)).toMatchObject({ principal: null, meses: [] });
  });
});

describe('tributos_simular', () => {
  it('con factura descuenta IGV, con boleta no, y no guarda nada', async () => {
    const antes = await analizar();
    const r = await simular({ partida: 'anotado', ventaCentimos: 118_000, compraCentimos: 59_000 });
    expect([r.antes, r.conFactura, r.conBoleta].map((c: any) => c.totalAPagarCentimos)).toEqual([1_900, 11_900, 20_900]);
    expect(await analizar()).toEqual(antes);
  });

  it('en el Nuevo RUS no calcula', async () => {
    await datosDe(dueno, 'politica_fiscal_guardar', { ...POLITICA_FISCAL_POR_DEFECTO, regimen: 'nrus' });
    expect(await simular({ partida: 'cero', ventaCentimos: 118_000 })).toMatchObject({ antes: null, motivo: expect.stringContaining('cuota fija') });
    expect((await analizar()).principal).toBeNull();
  });
});
