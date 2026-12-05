import { describe, expect, it } from 'vitest';
import { situacionDelPedido, textoDeAnularTodo } from './logica-anular-todo.ts';

describe('anular todo', () => {
  it('el botón dice cuántos pagos se van con la deuda', () => {
    expect(textoDeAnularTodo(0)).toBe('Anular la deuda');
    expect(textoDeAnularTodo(1)).toBe('Anular el pago y la deuda');
    expect(textoDeAnularTodo(3)).toBe('Anular los 3 pagos y la deuda');
  });

  it('solo un pedido abierto, y con permiso, se ofrece cancelar', () => {
    expect(situacionDelPedido({ codigo: 'PED-1', estado: 'confirmado' }, true)).toEqual({ cancelable: true, texto: 'Cancelar también el pedido PED-1' });
    expect(situacionDelPedido({ codigo: 'PED-1', estado: 'confirmado' }, false).cancelable).toBe(false);
    expect(situacionDelPedido({ codigo: 'PED-1', estado: 'entregado' }, true).texto).toContain('se queda en Pedidos');
    expect(situacionDelPedido({ codigo: 'PED-1', estado: 'cancelado' }, true).texto).toContain('ya está cancelado');
  });
});
