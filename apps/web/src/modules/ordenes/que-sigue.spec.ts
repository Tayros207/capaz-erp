import { describe, expect, it } from 'vitest';
import { queSigueDelPedido } from './que-sigue.ts';

const pedido = (estado: string, atrasado = false) => ({ estado, atrasado, entregaEl: '2026-11-25' }) as Parameters<typeof queSigueDelPedido>[0];

describe('qué sigue en un pedido', () => {
  it('un borrador pide confirmar', () => {
    expect(queSigueDelPedido(pedido('borrador'), null)).toMatchObject({ tono: 'accion', titulo: 'Todavía es un borrador' });
  });

  it('atrasado manda sobre el estado y dice para cuándo era', () => {
    const q = queSigueDelPedido(pedido('en_proceso', true), null);
    expect(q.tono).toBe('peligro');
    expect(q.titulo).toContain('25/11/2026');
    expect(q.texto).toContain('listo');
  });

  it('entregado distingue lo que falta cobrar, lo pagado y lo que no se sabe', () => {
    expect(queSigueDelPedido(pedido('entregado'), 39000).titulo).toBe('Entregado, pero falta cobrar S/ 390.00');
    expect(queSigueDelPedido(pedido('entregado'), 0).titulo).toBe('Entregado y pagado');
    expect(queSigueDelPedido(pedido('entregado'), null).titulo).toBe('Pedido entregado');
  });

  it('cancelado no pide nada', () => {
    expect(queSigueDelPedido(pedido('cancelado'), 100).tono).toBe('neutro');
  });
});
