import { describe, expect, it } from 'vitest';
import { FORMULARIO_VACIO, lineaVacia } from './logica.ts';
import { loQueFalta } from './lo-que-falta.ts';

const completa = { ...FORMULARIO_VACIO, cliente: { id: 'c1', nombre: 'Ana' }, lineas: [{ ...lineaVacia('a'), descripcion: 'Volantes', precioUnitarioMilesimas: 120_000 }] };

describe('lo que falta para confirmar un pedido', () => {
  it('en una hoja en blanco pide cliente y detalle', () => {
    expect(loQueFalta({ ...FORMULARIO_VACIO, lineas: [lineaVacia('a')] }, '2026-11-30', false)).toEqual(['elegir el cliente', 'escribir qué te pide']);
  });

  it('con todo puesto no falta nada, salvo el pago si se pide', () => {
    expect(loQueFalta(completa, '2026-11-30', false)).toEqual([]);
    expect(loQueFalta(completa, '2026-11-30', true)).toEqual(['elegir cómo paga']);
  });

  it('avisa de una fila a medias y de una entrega en el pasado', () => {
    const f = { ...completa, entregaEl: '2026-11-01', lineas: [{ ...lineaVacia('a'), descripcion: 'Volantes' }] };
    expect(loQueFalta(f, '2026-11-30', false)).toEqual(['completar las filas del detalle', 'corregir la fecha de entrega']);
  });
});
