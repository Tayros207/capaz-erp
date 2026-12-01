import { MessageCircle } from 'lucide-react';
import { Link } from 'react-router';
import { formatearSoles, type PedidoCompletoDto } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { SiguientePaso } from '../../shared/ui/siguiente-paso.tsx';
import { enviarPorWhatsApp } from './acciones-documentos.ts';
import { mensajeDePedidoListo } from './documentos.ts';
import type { SaldoDelPedido } from './deuda-del-pedido.ts';
import type { Paso } from './logica.ts';
import { queSigueDelPedido } from './que-sigue.ts';

const ENLACE = 'inline-flex min-h-(--alto-control) items-center rounded-control border border-borde bg-superficie px-3.5 text-sm font-medium text-texto shadow-sutil hover:border-borde-fuerte hover:bg-superficie-alta';

type Props = {
  pedido: PedidoCompletoDto;
  pagos: SaldoDelPedido | null;
  /** El paso que toca, si la persona puede darlo. */
  paso: Paso | null;
  ocupado: boolean;
  alDarPaso: (paso: Paso) => void;
};

/** Lo primero de la ficha: en qué está el pedido, qué hacer ahora y, si falta plata, ir a cobrarla. */
export function TarjetaQueSigue({ pedido, pagos, paso, ocupado, alDarPaso }: Props) {
  const saldo = pagos?.saldoCentimos ?? null;
  const q = queSigueDelPedido(pedido, saldo);
  const cobrar = pagos !== null && pagos.saldoCentimos > 0 && pedido.estado !== 'cancelado';
  return (
    <SiguientePaso tono={q.tono} titulo={q.titulo} texto={q.texto}>
      {paso ? <Boton variante="primario" tamano="grande" cargando={ocupado} onClick={() => alDarPaso(paso)}>{paso.texto}</Boton> : null}
      {pedido.estado === 'listo' ? <Boton onClick={() => void enviarPorWhatsApp(pedido, mensajeDePedidoListo(pedido))}><MessageCircle aria-hidden className="size-4" />Avisar que está listo</Boton> : null}
      {pedido.estado === 'entregado' ? <Link to={`/m/ordenes/nuevo?copiar=${pedido.id}`} className={ENLACE}>Repetir pedido</Link> : null}
      {cobrar ? <Link to={`/m/registro/deudas/${pagos.deudaId}?nuevo=abono`} className={ENLACE}>Cobrar {formatearSoles(pagos.saldoCentimos)}</Link> : null}
    </SiguientePaso>
  );
}
