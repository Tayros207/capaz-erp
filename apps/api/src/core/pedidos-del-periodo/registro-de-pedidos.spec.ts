import { describe, expect, it } from 'vitest';
import type { ContextoDeHerramienta } from '../herramientas/tipos.js';
import { RegistroDePedidosDelPeriodo } from './registro-de-pedidos.js';

const fuente = { modulo: 'ordenes', permiso: 'ordenes:ver', leer: async () => [{ id: 'p1' }] as never };
const ctx = (acceso: Record<string, unknown> | null, permisos = ['ordenes:ver']) => ({ permisos, modulos: acceso ? [{ codigo: 'ordenes', ...acceso }] : [] }) as unknown as ContextoDeHerramienta;
const leer = (r: RegistroDePedidosDelPeriodo, c: ContextoDeHerramienta) => r.leer({} as never, c, { desde: '2026-12-01', hasta: '2026-12-31' });

describe('RegistroDePedidosDelPeriodo', () => {
  it('solo entrega los pedidos a quien los ve todos; a los demás les dice que no se sabe', async () => {
    const r = new RegistroDePedidosDelPeriodo();
    expect(await leer(r, ctx({ puedeEntrar: true, alcance: 'todos' }))).toEqual({ pedidos: null, sinModulo: true });
    r.agregar(fuente);
    expect(await leer(r, ctx(null))).toEqual({ pedidos: null, sinModulo: true });
    expect(await leer(r, ctx({ puedeEntrar: false, motivo: 'sin_asignar' }))).toEqual({ pedidos: null, sinModulo: false });
    expect(await leer(r, ctx({ puedeEntrar: true, alcance: 'propios' }))).toEqual({ pedidos: null, sinModulo: false });
    expect(await leer(r, ctx({ puedeEntrar: true, alcance: 'todos' }, []))).toEqual({ pedidos: null, sinModulo: false });
    expect(await leer(r, ctx({ puedeEntrar: true, alcance: 'todos' }))).toEqual({ pedidos: [{ id: 'p1' }], sinModulo: false });
    expect(() => r.agregar(fuente)).toThrow(/Ya hay una fuente/);
  });
});
