import { ESTADOS_CANCELABLES_DE_PEDIDO, type PedidoDeListaDto } from '@capaz/shared';

// Lógica pura de «Anular todo»: qué dice el botón y qué pasa con el pedido del que nació la deuda.

export function textoDeAnularTodo(pagos: number): string {
  if (pagos === 0) return 'Anular la deuda';
  return pagos === 1 ? 'Anular el pago y la deuda' : `Anular los ${pagos} pagos y la deuda`;
}

export type SituacionDelPedido = { cancelable: boolean; texto: string };

/** Un pedido abierto se puede cancelar junto con la deuda; uno entregado o ya cancelado se queda como está. */
export function situacionDelPedido(p: Pick<PedidoDeListaDto, 'codigo' | 'estado'>, puedeCancelar: boolean): SituacionDelPedido {
  if (p.estado === 'cancelado') return { cancelable: false, texto: `El pedido ${p.codigo} ya está cancelado.` };
  if (!ESTADOS_CANCELABLES_DE_PEDIDO.includes(p.estado)) return { cancelable: false, texto: `El pedido ${p.codigo} ya no se puede cancelar: se queda en Pedidos.` };
  if (!puedeCancelar) return { cancelable: false, texto: `El pedido ${p.codigo} se queda en Pedidos: no tienes permiso para cancelarlo.` };
  return { cancelable: true, texto: `Cancelar también el pedido ${p.codigo}` };
}
