import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { abrirSesion, activarModulo, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { datosDe } from './pruebas-de-registro.js';

// El trabajo que se pagó, dentro de la constancia: sale del pedido u orden de origen, y volver a emitir lo pone al día.

let app: AppDePruebas;
let dueno: Sesion;
let cliente: string;
let otroCliente: string;

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  dueno = await abrirSesion(app, 'Dueña');
  const empresa = await crearEmpresa(dueno, 'Constancias con detalle');
  await Promise.all([activarModulo(empresa, 'ordenes'), activarModulo(empresa, 'produccion')]);
  cliente = (await datosDe(dueno, 'clientes_crear', { nombre: 'Wilfredo Hot Stamping' })).id;
  otroCliente = (await datosDe(dueno, 'clientes_crear', { nombre: 'Otro cliente' })).id;
});
afterAll(async () => {
  await app.cerrar();
});

const tarjetas = { descripcion: 'Tarjetas con hot stamping', unidad: 'millar', cantidadMilesimas: 1_000, precioUnitarioMilesimas: 120_000, material: 'couché 350 g', medida: '9 x 5 cm', acabado: 'hot stamping dorado' };

async function pedidoDe(clienteId: string): Promise<string> {
  const p = await datosDe(dueno, 'pedido_crear', { clienteId, lineas: [tarjetas] });
  await datosDe(dueno, 'pedido_confirmar', { id: p.id });
  return p.id;
}

/** Una cuenta de S/ 120.00 ya pagada, con el origen que se le indique. */
async function cuentaPagada(concepto: string, origen: { origenTipo: string; origenId: string } | Record<string, never> = {}): Promise<string> {
  const d = await datosDe(dueno, 'deuda_crear', { tipo: 'por_cobrar', contactoId: cliente, concepto, totalCentimos: 12_000, ...origen });
  await datosDe(dueno, 'deuda_abonar', { id: d.id, montoCentimos: 12_000 });
  return d.id;
}
const emitir = async (deudaId: string, extra: Record<string, unknown> = {}) => datosDe(dueno, 'constancia_emitir', { deudaId, ...extra });

describe('el detalle del trabajo', () => {
  it('una cuenta de un pedido lleva sus líneas con la ficha y los totales', async () => {
    const d = await cuentaPagada('Pedido', { origenTipo: 'pedido', origenId: await pedidoDe(cliente) });
    const { constancia } = await emitir(d);
    expect(constancia.trabajo).toMatchObject({
      lineas: [{ descripcion: 'Tarjetas con hot stamping', unidad: 'millar', cantidadMilesimas: 1_000, importeCentimos: 12_000, material: 'couché 350 g', medida: '9 x 5 cm', colores: null, acabado: 'hot stamping dorado' }],
      totalCentimos: 12_000,
    });
    expect(constancia.trabajo.subtotalCentimos + constancia.trabajo.igvCentimos).toBe(12_000);
  });

  it('una orden de producción también, sin IGV', async () => {
    const o = await datosDe(dueno, 'produccion_orden_crear', { clienteId: cliente, lineas: [{ descripcion: 'Volantes', cantidadMilesimas: 1_000_000, precioUnitarioMilesimas: 120, medida: 'A5' }] });
    const d = await cuentaPagada('Orden', { origenTipo: 'produccion', origenId: o.id });
    expect((await emitir(d)).constancia.trabajo).toMatchObject({ lineas: [{ descripcion: 'Volantes', medida: 'A5', importeCentimos: 12_000 }], igvCentimos: 0, totalCentimos: 12_000 });
  });

  it('anotada a mano, con un origen que no existe o que es de otro cliente: sin detalle', async () => {
    const casos = [
      await cuentaPagada('A mano'),
      await cuentaPagada('Origen perdido', { origenTipo: 'pedido', origenId: randomUUID() }),
      await cuentaPagada('Origen que no es un identificador', { origenTipo: 'pedido', origenId: 'PED-1' }),
      await cuentaPagada('Pedido ajeno', { origenTipo: 'pedido', origenId: await pedidoDe(otroCliente) }),
    ];
    for (const d of casos) expect((await emitir(d)).constancia.trabajo).toBeNull();
  });
});

describe('volver a emitir', () => {
  it('anula la vigente con su motivo y saca otra con número nuevo y los datos de hoy', async () => {
    const d = await cuentaPagada('Se vuelve a emitir');
    const primera = (await emitir(d)).constancia;
    await datosDe(dueno, 'clientes_editar', { id: cliente, documentoTipo: 'ruc', documentoNumero: '20601234567' });

    expect((await emitir(d)).yaExistia).toBe(true);
    const segunda = await emitir(d, { reemitir: true });
    expect(segunda).toMatchObject({ yaExistia: false, constancia: { estado: 'vigente', clienteDocumento: 'RUC 20601234567' } });
    expect(segunda.constancia.codigo).not.toBe(primera.codigo);
    expect((await datosDe(dueno, 'constancias_listar', { deudaId: d })).items).toMatchObject([
      { id: segunda.constancia.id, estado: 'vigente' },
      { id: primera.id, estado: 'anulada', clienteDocumento: null, motivoAnulacion: 'Se volvió a emitir con otro número' },
    ]);
  });
});
