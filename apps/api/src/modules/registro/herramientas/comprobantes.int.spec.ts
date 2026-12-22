import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { abrirSesion, agregarMiembro, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { codigoDe, datosDe } from './pruebas-de-registro.js';

// Comprobantes anotados a mano por HTTP real: anotar, no repetir, anular, listar y no cruzar empresas.

let app: AppDePruebas;
let dueno: Sesion;
let vendedor: Sesion; // completo, alcance «propios»
let otraDueña: Sesion;
let proveedor: string;

const factura = (extra: Record<string, unknown> = {}) => ({ sentido: 'venta', tipo: '01', serie: 'F001', numero: '125', fechaEmision: '2026-11-18', baseCentimos: 10_000, igvCentimos: 1_800, ...extra });

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  [dueno, vendedor, otraDueña] = await Promise.all(['Dueña', 'Vendedora', 'Otra'].map((n) => abrirSesion(app, n)));
  const A = await crearEmpresa(dueno, 'Comprobantes');
  await crearEmpresa(otraDueña, 'Otra empresa');
  await agregarMiembro(app, A, vendedor, { modulo: 'registro', nivel: 'completo', alcance: 'propios' });
  proveedor = (await datosDe(dueno, 'clientes_crear', { nombre: 'Papelera Sur', tipo: 'proveedor' })).id;
});
afterAll(async () => {
  await app.cerrar();
});

describe('comprobantes', () => {
  it('anota una factura de venta: el total es base + IGV + no gravado', async () => {
    const c = await datosDe(dueno, 'comprobante_registrar', factura({ noGravadoCentimos: 500, origenTipo: 'pedido', origenId: 'p-1' }));
    expect(c).toMatchObject({ sentido: 'venta', tipo: '01', serie: 'F001', numero: '125', baseCentimos: 10_000, igvCentimos: 1_800, noGravadoCentimos: 500, totalCentimos: 12_300, estado: 'vigente', moneda: 'PEN', origenTipo: 'pedido', origenId: 'p-1' });
  });

  it('no deja anotar dos veces el mismo comprobante, pero sí el mismo número de otro proveedor o de otra serie', async () => {
    expect(codigoDe(await dueno.herramienta('comprobante_registrar', factura()))).toBe('conflicto');
    expect((await dueno.herramienta('comprobante_registrar', factura({ serie: 'F002' }))).cuerpo.ok).toBe(true);
    // Compras: el número lo pone el proveedor, así que el mismo número en otro proveedor es otro comprobante.
    const compra = { sentido: 'compra', tipo: '01', serie: 'E001', numero: '77', fechaEmision: '2026-11-10', baseCentimos: 5_000, igvCentimos: 900 };
    expect((await dueno.herramienta('comprobante_registrar', { ...compra, contactoId: proveedor })).cuerpo.ok).toBe(true);
    expect(codigoDe(await dueno.herramienta('comprobante_registrar', { ...compra, contactoId: proveedor }))).toBe('conflicto');
    const otro = (await datosDe(dueno, 'clientes_crear', { nombre: 'Insumos Norte', tipo: 'proveedor' })).id;
    expect((await dueno.herramienta('comprobante_registrar', { ...compra, contactoId: otro })).cuerpo.ok).toBe(true);
  });

  it('rechaza lo que no cuadra: nota sin comprobante que modifica, tipo de cambio en soles, contacto inexistente', async () => {
    expect(codigoDe(await dueno.herramienta('comprobante_registrar', factura({ tipo: '07', serie: 'FC01', numero: '1' })))).toBe('argumentos_invalidos');
    expect(codigoDe(await dueno.herramienta('comprobante_registrar', factura({ serie: 'F009', tipoCambioMilesimas: 3_700 })))).toBe('argumentos_invalidos');
    expect(codigoDe(await dueno.herramienta('comprobante_registrar', factura({ serie: 'F009', contactoId: '0192f0c4-7b1e-7000-8000-0000000000ff' })))).toBe('no_encontrado');
    const nota = await dueno.herramienta('comprobante_registrar', factura({ tipo: '07', serie: 'FC01', numero: '1', modificaTipo: '01', modificaSerie: 'F001', modificaNumero: '125' }));
    expect(nota.cuerpo.datos).toMatchObject({ tipo: '07', modificaSerie: 'F001' });
  });

  it('F001-125 y F001-00000125 son el mismo comprobante, y una compra con factura lleva proveedor', async () => {
    expect(codigoDe(await dueno.herramienta('comprobante_registrar', factura({ numero: '0000125' })))).toBe('conflicto');
    const sinProveedor = await dueno.herramienta('comprobante_registrar', { sentido: 'compra', tipo: '01', serie: 'E009', numero: '5', fechaEmision: '2026-11-10', baseCentimos: 100, igvCentimos: 18 });
    expect(codigoDe(sinProveedor)).toBe('argumentos_invalidos');
    expect((await dueno.herramienta('comprobante_registrar', { sentido: 'compra', tipo: '12', serie: 'T001', numero: '5', fechaEmision: '2026-11-10', baseCentimos: 100, igvCentimos: 18 })).cuerpo.ok).toBe(true);
  });

  it('lista por fecha de emisión con los datos del proveedor, y por origen', async () => {
    const todos = await datosDe(dueno, 'comprobantes_listar', { desde: '2026-11-01', hasta: '2026-11-30' });
    expect(todos.total).toBe(todos.items.length);
    const compras = await datosDe(dueno, 'comprobantes_listar', { sentido: 'compra' });
    expect(compras.items.map((c: any) => c.contactoNombre).filter(Boolean).sort()).toEqual(['Insumos Norte', 'Papelera Sur']);
    const delPedido = await datosDe(dueno, 'comprobantes_listar', { origenTipo: 'pedido', origenId: 'p-1' });
    expect(delPedido.items.map((c: any) => `${c.serie}-${c.numero}`)).toEqual(['F001-125']);
  });

  it('anula con motivo: sale de la lista, se puede volver a anotar y no se anula dos veces', async () => {
    const c = await datosDe(dueno, 'comprobante_registrar', factura({ serie: 'F050', numero: '9' }));
    const anulado = await datosDe(dueno, 'comprobante_anular', { id: c.id, motivo: 'Número mal digitado' });
    expect(anulado).toMatchObject({ estado: 'anulado', motivoAnulacion: 'Número mal digitado', anulacion: 'error' });
    const baja = await datosDe(dueno, 'comprobante_registrar', factura({ serie: 'F051', numero: '1' }));
    expect(await datosDe(dueno, 'comprobante_anular', { id: baja.id, motivo: 'Se dio de baja en SUNAT', clase: 'baja' })).toMatchObject({ estado: 'anulado', anulacion: 'baja' });
    expect(codigoDe(await dueno.herramienta('comprobante_anular', { id: c.id, motivo: 'otra vez' }))).toBe('conflicto');
    const vigentes = await datosDe(dueno, 'comprobantes_listar', { sentido: 'venta' });
    expect(vigentes.items.some((x: any) => x.id === c.id)).toBe(false);
    const conAnulados = await datosDe(dueno, 'comprobantes_listar', { sentido: 'venta', incluirAnulados: true });
    expect(conAnulados.items.some((x: any) => x.id === c.id)).toBe(true);
    expect((await dueno.herramienta('comprobante_registrar', factura({ serie: 'F050', numero: '9' }))).cuerpo.ok).toBe(true);
    // Lo dado de baja existe: no se anota de nuevo con el mismo número.
    expect(codigoDe(await dueno.herramienta('comprobante_registrar', factura({ serie: 'F051', numero: '1' })))).toBe('conflicto');
  });

  it('corregir cambia el comprobante en un paso y, si el nuevo se rechaza, el original sigue vigente', async () => {
    const original = await datosDe(dueno, 'comprobante_registrar', factura({ serie: 'F170', numero: '1', origenTipo: 'pedido', origenId: 'p-7' }));
    await datosDe(dueno, 'comprobante_registrar', factura({ serie: 'F170', numero: '2' }));
    expect(codigoDe(await dueno.herramienta('comprobante_corregir', { id: original.id, comprobante: factura({ serie: 'F170', numero: '2' }) }))).toBe('conflicto');
    const vigentes = async () => (await datosDe(dueno, 'comprobantes_listar', { sentido: 'venta' })).items.filter((x: any) => x.serie === 'F170');
    expect((await vigentes()).map((x: any) => x.numero).sort()).toEqual(['1', '2']);
    // El mismo número con otro importe: el anterior deja libre su número.
    const corregido = await datosDe(dueno, 'comprobante_corregir', { id: original.id, comprobante: factura({ serie: 'F170', numero: '1', baseCentimos: 20_000, igvCentimos: 3_600 }) });
    expect(corregido).toMatchObject({ totalCentimos: 23_600, origenTipo: 'pedido', origenId: 'p-7', estado: 'vigente' });
    expect((await vigentes()).map((x: any) => x.totalCentimos).sort()).toEqual([11_800, 23_600]);
    expect(codigoDe(await dueno.herramienta('comprobante_corregir', { id: original.id, comprobante: factura({ serie: 'F170', numero: '3' }) }))).toBe('conflicto');
  });

  it('con alcance «propios» no se entrega la lista de la empresa ni se anula lo ajeno', async () => {
    const ajeno = await datosDe(dueno, 'comprobante_registrar', factura({ serie: 'F060', numero: '1' }));
    expect(codigoDe(await vendedor.herramienta('comprobantes_listar', {}))).toBe('sin_permiso');
    expect(codigoDe(await vendedor.herramienta('comprobante_anular', { id: ajeno.id, motivo: 'x' }))).toBe('no_encontrado');
  });

  it('otra empresa no ve ni toca los comprobantes', async () => {
    const mio = await datosDe(dueno, 'comprobante_registrar', factura({ serie: 'F070', numero: '1' }));
    expect((await datosDe(otraDueña, 'comprobantes_listar', {})).total).toBe(0);
    expect(codigoDe(await otraDueña.herramienta('comprobante_anular', { id: mio.id, motivo: 'x' }))).toBe('no_encontrado');
    // El mismo número se puede anotar en otra empresa: la unicidad es por empresa.
    expect((await otraDueña.herramienta('comprobante_registrar', factura({ serie: 'F070', numero: '1' }))).cuerpo.ok).toBe(true);
  });
});

describe('comprobantes que vienen de una factura de Compras', () => {
  const FACTURA = '0192f0c4-7b1e-7000-8000-0000000000a1';
  const OTRA_FACTURA = '0192f0c4-7b1e-7000-8000-0000000000a2';
  let otroProveedor: string;
  const deFactura = (extra: Record<string, unknown> = {}) => ({ sentido: 'compra', tipo: '01', serie: 'E501', numero: '10', fechaEmision: '2026-11-10', baseCentimos: 5_000, igvCentimos: 900, contactoId: proveedor, origenTipo: 'factura_de_proveedor', origenId: FACTURA, ...extra });

  beforeAll(async () => {
    otroProveedor = (await datosDe(dueno, 'clientes_crear', { nombre: 'Papelera Andina', tipo: 'proveedor' })).id;
  });

  it('se anota con su factura de origen y se encuentra por ella', async () => {
    const c = await datosDe(dueno, 'comprobante_registrar', deFactura());
    expect(c).toMatchObject({ origenTipo: 'factura_de_proveedor', origenId: FACTURA, periodo: '2026-11' });
    const lista = await datosDe(dueno, 'comprobantes_listar', { origenTipo: 'factura_de_proveedor', origenId: FACTURA });
    expect(lista.items.map((x: any) => x.id)).toEqual([c.id]);
  });

  it('una factura de Compras no se anota dos veces, ni con otro proveedor ni con otros datos', async () => {
    const r = await dueno.herramienta('comprobante_registrar', deFactura({ contactoId: otroProveedor, serie: 'E999', numero: '1' }));
    expect(codigoDe(r)).toBe('conflicto');
    expect(r.cuerpo.error.mensaje).toBe('Esa factura de Compras ya está anotada como E501-10: anula ese comprobante si la quieres anotar de nuevo.');
  });

  it('si el comprobante se anuló por error, la factura se puede volver a anotar', async () => {
    const [c] = (await datosDe(dueno, 'comprobantes_listar', { origenTipo: 'factura_de_proveedor', origenId: FACTURA })).items;
    await datosDe(dueno, 'comprobante_anular', { id: c.id, motivo: 'Número mal digitado' });
    const otra = await datosDe(dueno, 'comprobante_registrar', deFactura({ serie: 'E502', numero: '11' }));
    expect(otra).toMatchObject({ serie: 'E502', origenId: FACTURA, estado: 'vigente' });
  });

  it('solo una compra puede venir de una factura de proveedor, y se identifica con su código', async () => {
    expect(codigoDe(await dueno.herramienta('comprobante_registrar', deFactura({ sentido: 'venta', serie: 'F801', numero: '1', origenId: OTRA_FACTURA })))).toBe('argumentos_invalidos');
    expect(codigoDe(await dueno.herramienta('comprobante_registrar', deFactura({ serie: 'E503', numero: '1', origenId: 'f-17' })))).toBe('argumentos_invalidos');
  });

  it('se declara en otro mes: el periodo queda y vuelve en el comprobante', async () => {
    const c = await datosDe(dueno, 'comprobante_registrar', deFactura({ serie: 'E504', numero: '3', origenId: OTRA_FACTURA, periodo: '2026-12' }));
    expect(c).toMatchObject({ fechaEmision: '2026-11-10', periodo: '2026-12', origenId: OTRA_FACTURA });
  });

  it('la unicidad es por empresa: otra empresa puede anotar un comprobante con el mismo origen', async () => {
    const suyo = (await datosDe(otraDueña, 'clientes_crear', { nombre: 'Proveedor de otra', tipo: 'proveedor' })).id;
    expect((await otraDueña.herramienta('comprobante_registrar', deFactura({ contactoId: suyo, origenId: OTRA_FACTURA }))).cuerpo.ok).toBe(true);
  });
});
