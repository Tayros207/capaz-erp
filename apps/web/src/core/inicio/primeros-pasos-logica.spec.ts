import { describe, expect, it } from 'vitest';
import type { Yo } from '@capaz/shared';
import { mostrarPrimerosPasos, pasosDe } from './primeros-pasos-logica.ts';

const yo = (permisos: string[]) => ({ permisos, modulos: [] }) as unknown as Yo;

describe('primeros pasos', () => {
  const pasos = pasosDe(yo(['empresa:configurar', 'productos:editar', 'clientes:editar']));
  const nueva = { empresa: 0, producto: 0, cliente: 0 };

  it('solo ofrece lo que la persona puede hacer', () => {
    expect(pasos.map((p) => p.clave)).toEqual(['empresa', 'producto', 'cliente']);
    expect(pasosDe(yo([]))).toEqual([]);
  });

  it('se ve en una empresa nueva, y sigue mientras avanza', () => {
    expect(mostrarPrimerosPasos(pasos, nueva, false)).toBe(true);
    expect(mostrarPrimerosPasos(pasos, { ...nueva, cliente: 1 }, false)).toBe(true);
  });

  it('espera a saberlo todo antes de mostrar nada', () => {
    expect(mostrarPrimerosPasos(pasos, { empresa: 0, producto: 0 }, false)).toBe(false);
    expect(mostrarPrimerosPasos(pasos, nueva, true)).toBe(false);
  });

  it('no aparece en una empresa con pedidos o con varios clientes, aunque no use el catálogo', () => {
    expect(mostrarPrimerosPasos(pasos, { ...nueva, pedido: 1 }, true)).toBe(false);
    expect(mostrarPrimerosPasos(pasos, { ...nueva, cliente: 5 }, false)).toBe(false);
  });

  it('desaparece al terminar, y los datos de la empresa solos no la retienen', () => {
    expect(mostrarPrimerosPasos(pasos, { empresa: 0, producto: 1, cliente: 1 }, false)).toBe(false);
  });
});
