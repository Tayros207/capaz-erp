import { formatearSoles, type ComprobanteDto } from '@capaz/shared';
import { Boton } from '../../../shared/ui/boton.tsx';
import type { Extras } from '../contador/extras.ts';
import { formularioDePedido, type FormularioDeComprobante } from './formulario-comprobante.ts';

// Las ventas del mes que salen de un pedido y todavía no tienen su comprobante: el pedido ya trae el cliente y los importes.

const MAXIMO = 12;

type Props = { extras: Extras; dia: string; puedeAnotar: boolean; alAnotar: (f: FormularioDeComprobante) => void };

export function PedidosSinComprobante({ extras, dia, puedeAnotar, alAnotar }: Props) {
  if (extras.pedidos === null) return null;
  const delPedido = new Set<string>();
  for (const c of extras.comprobantes ?? ([] as readonly ComprobanteDto[])) if (c.estado === 'vigente' && c.origenTipo === 'pedido' && c.origenId) delPedido.add(c.origenId);
  const pedidos = extras.pedidos;
  const sin = pedidos.filter((p) => !delPedido.has(p.id));
  return (
    <section aria-label="Pedidos sin comprobante" className="flex flex-col gap-1">
      <h3 className="text-sm font-semibold text-texto">Pedidos del mes: {pedidos.length - sin.length} de {pedidos.length} con comprobante</h3>
      {sin.length === 0 ? <p className="text-sm text-texto-suave">Todos los pedidos del mes tienen su comprobante anotado.</p> : (
        <ul className="m-0 flex list-none flex-col divide-y divide-borde p-0">
          {sin.slice(0, MAXIMO).map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
              <span className="min-w-0 break-words">{p.codigo} · {p.clienteNombre} · <span className="whitespace-nowrap tabular-nums">{formatearSoles(p.totalCentimos)}</span></span>
              {puedeAnotar ? <Boton onClick={() => alAnotar(formularioDePedido(p, extras.documentos?.get(p.clienteId), dia))}>Anotar comprobante</Boton> : null}
            </li>
          ))}
        </ul>
      )}
      {sin.length > MAXIMO ? <p className="text-sm text-texto-suave">y {sin.length - MAXIMO} pedidos más sin comprobante.</p> : null}
    </section>
  );
}
