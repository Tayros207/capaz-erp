import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { abrirSesion, crearEmpresa, type Sesion } from '../../herramientas/http-de-pruebas.js';

// `clientes_buscar` con un número: encontrar a alguien por su DNI, su RUC o un teléfono.

let app: AppDePruebas;
let dueno: Sesion;
let ajeno: Sesion;

const datos = (r: { cuerpo?: any }) => {
  if (!r.cuerpo?.ok) throw new Error(JSON.stringify(r.cuerpo));
  return r.cuerpo.datos;
};
const buscar = async (s: Sesion, texto: string): Promise<string[]> => datos(await s.herramienta('clientes_buscar', { texto })).items.map((c: { nombre: string }) => c.nombre);
const crear = async (s: Sesion, args: Record<string, unknown>): Promise<string> => datos(await s.herramienta('clientes_crear', args)).id;

beforeAll(async () => {
  app = await levantarApp({ alta: 'abierta' });
  [dueno, ajeno] = await Promise.all(['Dueña', 'Ajena'].map((n) => abrirSesion(app, n)));
  await crearEmpresa(dueno, 'Buscar por número');
  await crearEmpresa(ajeno, 'Otra empresa');
  await crear(dueno, { nombre: 'Rosa Quispe', documentoTipo: 'dni', documentoNumero: '46781234', telefono: '987 654 321' });
  await crear(dueno, { nombre: 'Rosa Quispe E.I.R.L.', documentoTipo: 'ruc', documentoNumero: '10467812345' });
  const colegio = await crear(dueno, { nombre: 'Colegio San José', telefono: '+51 999 111 222' });
  datos(await dueno.herramienta('clientes_contacto_guardar', { clienteId: colegio, nombre: 'Secretaria', telefono: '912-345-678' }));
});
afterAll(async () => { await app.cerrar(); });

describe('clientes_buscar con un número', () => {
  it('encuentra por DNI y pone primero a quien tiene justo ese documento', async () => {
    expect(await buscar(dueno, '46781234')).toEqual(['Rosa Quispe', 'Rosa Quispe E.I.R.L.']);
    expect(await buscar(dueno, '10467812345')).toEqual(['Rosa Quispe E.I.R.L.']);
  });

  it('encuentra por teléfono, con o sin espacios y código del país, también el de un contacto', async () => {
    expect(await buscar(dueno, '987654321')).toEqual(['Rosa Quispe']);
    expect(await buscar(dueno, '+51 987-654-321')).toEqual(['Rosa Quispe']);
    expect(await buscar(dueno, '999111222')).toEqual(['Colegio San José']);
    expect(await buscar(dueno, '912 345 678')).toEqual(['Colegio San José']);
  });

  it('pocas cifras no buscan números y el nombre sigue funcionando', async () => {
    expect(await buscar(dueno, '4321')).toEqual([]);
    expect(await buscar(dueno, 'colegio')).toEqual(['Colegio San José']);
  });

  it('otra empresa no encuentra nada', async () => {
    expect(await buscar(ajeno, '46781234')).toEqual([]);
  });
});
