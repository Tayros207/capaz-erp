import { describe, expect, it } from 'vitest';
import type { Yo } from '@capaz/shared';
import { accionesNuevas } from './acciones-nuevas.ts';

const modulo = (codigo: string, puedeEscribir: boolean) => ({ codigo, acceso: { puedeEntrar: true, puedeEscribir } });
const yo = (modulos: unknown[], permisos: string[]) => ({ modulos, permisos }) as unknown as Yo;

describe('acciones de «Nuevo»', () => {
  it('solo ofrece lo que la persona puede hacer', () => {
    const claves = accionesNuevas(yo([modulo('ordenes', true), modulo('registro', false)], ['clientes:editar'])).map((a) => a.clave);
    expect(claves).toEqual(['pedido', 'cliente']);
  });

  it('sin permisos no ofrece nada', () => {
    expect(accionesNuevas(yo([], []))).toEqual([]);
  });
});
