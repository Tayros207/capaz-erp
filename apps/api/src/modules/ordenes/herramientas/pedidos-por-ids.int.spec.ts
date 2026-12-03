import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { abrirSesion, activarModulo, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { crearBorrador, crearCliente, datos, linea } from './pruebas-de-pedidos.js';

// `pedidos_listar` con `ids`: lo usan otras pantallas para decir qué trabajo es un pedido.

let app: AppDePruebas;
let dueno: Sesion;
let ajeno: Sesion;
const ids: string[] = [];

const listar = async (s: Sesion, args: Record<string, unknown>) => datos(await s.herramienta('pedidos_listar', { estado: 'todos', ...args })).items;

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  [dueno, ajeno] = await Promise.all(['Dueña', 'Ajena'].map((n) => abrirSesion(app, n)));
  const empresaA = await crearEmpresa(dueno, 'Por ids A');
  const empresaB = await crearEmpresa(ajeno, 'Por ids B');
  await Promise.all([activarModulo(empresaA, 'ordenes'), activarModulo(empresaB, 'ordenes')]);
  const cliente = await crearCliente(dueno, 'Colegio');
  for (const trabajo of ['500 volantes', 'Banner 3x2', 'Tarjetas']) ids.push((await crearBorrador(dueno, cliente, { lineas: [linea(trabajo, 10)] })).id);
});
afterAll(async () => { await app.cerrar(); });

describe('pedidos_listar con ids', () => {
  it('trae solo esos, con su trabajo', async () => {
    const items = await listar(dueno, { ids: [ids[0], ids[2]] });
    expect(items.map((p: { trabajo: { descripcion: string } }) => p.trabajo.descripcion).sort()).toEqual(['500 volantes', 'Tarjetas']);
  });

  it('otra empresa no ve nada aunque conozca los ids', async () => {
    expect(await listar(ajeno, { ids })).toEqual([]);
  });
});
