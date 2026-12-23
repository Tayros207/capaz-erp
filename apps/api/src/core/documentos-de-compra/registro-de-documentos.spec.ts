import { describe, expect, it } from 'vitest';
import type { ContextoDeHerramienta } from '../herramientas/tipos.js';
import { RegistroDeDocumentosDeCompra } from './registro-de-documentos.js';

const RANGO = { desde: '2026-12-01', hasta: '2026-12-31' };
const fuente = { modulo: 'compras', permiso: 'compras:ver', leer: async () => [{ id: 'f1' }] as never };
const ctx = (acceso: { puedeEntrar: boolean; motivo?: string } | null, permisos = ['compras:ver']) => ({ permisos, modulos: acceso ? [{ codigo: 'compras', ...acceso }] : [] }) as unknown as ContextoDeHerramienta;
const leer = async (r: RegistroDeDocumentosDeCompra, c: ContextoDeHerramienta) => r.leer({} as never, c, RANGO);

describe('RegistroDeDocumentosDeCompra', () => {
  it('sin módulo o sin acceso no entrega nada y dice cuál de las dos', async () => {
    const r = new RegistroDeDocumentosDeCompra();
    expect(await leer(r, ctx({ puedeEntrar: true }))).toEqual({ lectura: 'sin_modulo', documentos: [] });
    r.agregar(fuente);
    expect((await leer(r, ctx(null))).lectura).toBe('sin_modulo');
    expect((await leer(r, ctx({ puedeEntrar: false, motivo: 'no_contratado' }))).lectura).toBe('sin_modulo');
    expect((await leer(r, ctx({ puedeEntrar: false, motivo: 'sin_asignar' }))).lectura).toBe('sin_acceso');
    expect(await leer(r, ctx({ puedeEntrar: true }, []))).toEqual({ lectura: 'sin_acceso', documentos: [] });
    expect(await leer(r, ctx({ puedeEntrar: true }))).toEqual({ lectura: 'incluidas', documentos: [{ id: 'f1' }] });
  });
  it('hay una sola fuente', () => {
    const r = new RegistroDeDocumentosDeCompra();
    r.agregar(fuente);
    expect(() => r.agregar(fuente)).toThrow(/Ya hay una fuente/);
  });
});
