import type { PedidoDeListaDto } from '@capaz/shared';
import { formatearSoles } from '../../shared/formato/soles.ts';
import type { Columna } from '../../shared/ui/datos/lista-tipos.ts';
import { formatearDia, textoDelTrabajo } from './logica.ts';
import { InsigniasDePedido } from './marco.tsx';

/** Con qué se reconoce un pedido: de quién es y qué hay que hacer; el código, en pequeño. */
function ClienteYTrabajo({ pedido }: { pedido: PedidoDeListaDto }) {
  const trabajo = textoDelTrabajo(pedido);
  return (
    <span className="flex min-w-0 flex-col">
      <span className="font-semibold break-words text-texto">{pedido.clienteNombre}</span>
      {trabajo ? <span className="line-clamp-2 font-normal break-words text-texto">{trabajo}</span> : null}
      <span className="text-xs font-normal whitespace-nowrap text-texto-suave">{pedido.codigo}</span>
    </span>
  );
}

/** Columnas de un pedido en la lista y en las entregas. */
export const COLUMNAS_DE_PEDIDOS: Array<Columna<PedidoDeListaDto>> = [
  { id: 'trabajo', titulo: 'Cliente y trabajo', principal: true, celda: (p) => <ClienteYTrabajo pedido={p} /> },
  { id: 'entrega', titulo: 'Entrega', sinCorte: true, celda: (p) => formatearDia(p.entregaEl) },
  { id: 'estado', titulo: 'Estado', celda: (p) => <InsigniasDePedido pedido={p} /> },
  { id: 'total', titulo: 'Total', alinear: 'derecha', celda: (p) => formatearSoles(p.totalCentimos) },
];
