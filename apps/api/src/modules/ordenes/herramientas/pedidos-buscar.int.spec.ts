import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { abrirSesion, activarModulo, crearEmpresa, type Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { confirmarCritica, crearBorrador, crearCliente, datos, linea } from './pruebas-de-pedidos.js';

// `pedidos_listar` con `texto`: encontrar un pedido por su código, por el cliente o por lo que hay que hacer.

let app: AppDePruebas;
let dueno: Sesion;
let ajeno: Sesion;
let codigo: string;

const buscar = async (s: Sesion, texto: string): Promise<string[]> =>
  datos(await s.herramienta('pedidos_listar', { estado: 'todos', texto })).items.map((p: { trabajo: { descripcion: string } }) => p.trabajo.descripcion).sort();

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  [dueno, ajeno] = await Promise.all(['Dueña', 'Ajena'].map((n) => abrirSesion(app, n)));
  const empresaA = await crearEmpresa(dueno, 'Buscar A');
  const empresaB = await crearEmpresa(ajeno, 'Buscar B');
  await Promise.all([activarModulo(empresaA, 'ordenes'), activarModulo(empresaB, 'ordenes')]);
  const colegio = await crearCliente(dueno, 'Colegio San José');
  const bodega = await crearCliente(dueno, 'Bodega Núñez');
  const volantes = await crearBorrador(dueno, colegio, { lineas: [linea('500 volantes', 10)] });
  codigo = datos(await confirmarCritica(dueno, 'pedido_confirmar', { id: volantes.id })).codigo;
  await crearBorrador(dueno, bodega, { lineas: [linea('Sobres', 5), linea('Señalética 50% descuento', 10)] });
});
afterAll(async () => { await app.cerrar(); });

describe('pedidos_listar con texto', () => {
  it('encuentra por el código entero y por su final', async () => {
    expect(await buscar(dueno, codigo)).toEqual(['500 volantes']);
    expect(await buscar(dueno, codigo.slice(-9).toLowerCase())).toEqual(['500 volantes']);
  });

  it('encuentra por el cliente y por cualquier línea, sin importar tildes ni mayúsculas', async () => {
    expect(await buscar(dueno, 'san jose')).toEqual(['500 volantes']);
    expect(await buscar(dueno, 'NUÑEZ')).toEqual(['Sobres']);
    expect(await buscar(dueno, 'senaletica')).toEqual(['Sobres']);
  });

  it('los comodines se buscan como texto y lo que no está no devuelve nada', async () => {
    expect(await buscar(dueno, '50%')).toEqual(['Sobres']);
    expect(await buscar(dueno, '%')).toEqual(['Sobres']);
    expect(await buscar(dueno, 'banderola')).toEqual([]);
  });

  it('otra empresa no encuentra nada', async () => {
    expect(await buscar(ajeno, 'volantes')).toEqual([]);
    expect(await buscar(ajeno, codigo)).toEqual([]);
  });
});
