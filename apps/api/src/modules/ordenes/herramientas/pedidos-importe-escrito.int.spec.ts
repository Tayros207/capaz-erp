import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { abrirSesion, activarModulo, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { codigo, crearBorrador, crearCliente, datos } from './pruebas-de-pedidos.js';

// El importe escrito de una línea (850 unidades a S/ 70.00, unitario 0.082) se guarda tal cual y no se pierde después.

let app: AppDePruebas;
let dueno: Sesion;
let cliente: string;

const VOLANTES = { descripcion: 'Volantes', cantidadMilesimas: 850_000, precioUnitarioMilesimas: 82, importeCentimos: 7_000 };

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  dueno = await abrirSesion(app, 'Dueña');
  const empresa = await crearEmpresa(dueno, 'Empresa del importe escrito');
  await activarModulo(empresa, 'ordenes');
  cliente = await crearCliente(dueno, 'Imprenta Sol');
});
afterAll(async () => {
  await app.cerrar();
});

const confirmado = async () => {
  const p = await crearBorrador(dueno, cliente, { lineas: [VOLANTES] });
  datos(await dueno.herramienta('pedido_confirmar', { id: p.id }));
  return datos(await dueno.herramienta('pedido_ver', { id: p.id }));
};
const delPedido = (p: any, extra: Record<string, unknown> = {}) => {
  const l = p.detalle[0];
  return { id: l.id, descripcion: l.descripcion, unidad: l.unidad, cantidadMilesimas: l.cantidadMilesimas, precioUnitarioMilesimas: l.precioUnitarioMilesimas, afectoIgv: l.afectoIgv, ...extra };
};
const corregir = (p: any, extra: Record<string, unknown>) => dueno.herramienta('pedido_corregir', { id: p.id, versionEsperada: p.version, motivoCodigo: 'precio_acordado', ...extra });

describe('importe escrito en un pedido', () => {
  it('se guarda S/ 70.00 al crear y se mantiene al cambiar el IGV del borrador', async () => {
    const p = await crearBorrador(dueno, cliente, { lineas: [VOLANTES] });
    expect(p).toMatchObject({ totalCentimos: 7_000, subtotalCentimos: 5_932, igvCentimos: 1_068 });
    expect(p.detalle[0]).toMatchObject({ precioUnitarioMilesimas: 82, importeCentimos: 7_000 });
    const sinIgv = datos(await dueno.herramienta('pedido_editar', { id: p.id, conIgv: false }));
    expect(sinIgv).toMatchObject({ totalCentimos: 7_000, igvCentimos: 0 });
  });
  it('rechaza un importe que no sale de esa cantidad y ese unitario', async () => {
    const r = await dueno.herramienta('pedido_crear', { clienteId: cliente, lineas: [{ ...VOLANTES, importeCentimos: 100 }] });
    expect(codigo(r)).toBe('argumentos_invalidos');
  });
  it('corregir solo la entrega no vuelve a multiplicar', async () => {
    const p = await confirmado();
    const r = datos(await corregir(p, { entregaEl: p.fecha }));
    expect(r.pedido.totalCentimos).toBe(7_000);
    expect(r.pedido.detalle[0].importeCentimos).toBe(7_000);
  });
  it('reenviar la línea sin importe, con la misma cantidad y precio, conserva el suyo', async () => {
    const p = await confirmado();
    const r = datos(await corregir(p, { lineas: [delPedido(p, { descripcion: 'Volantes A5' })] }));
    expect(r.pedido.totalCentimos).toBe(7_000);
  });
  it('pasa de 70.00 a 70.10 con el mismo unitario y deja huella; «fijar total» sigue funcionando', async () => {
    const p = await confirmado();
    const r = datos(await corregir(p, { lineas: [delPedido(p, { importeCentimos: 7_010 })] }));
    expect(r.pedido.totalCentimos).toBe(7_010);
    const v = datos(await dueno.herramienta('pedido_ver', { id: p.id }));
    expect(v.detalle[0]).toMatchObject({ precioUnitarioMilesimas: 82, importeCentimos: 7_010 });
    const fijado = datos(await corregir(v, { fijarTotalCentimos: 8_500 }));
    expect(fijado.pedido.totalCentimos).toBe(8_500);
    expect(fijado.pedido.detalle[0]).toMatchObject({ precioUnitarioMilesimas: 100, importeCentimos: 8_500 });
  });
});
