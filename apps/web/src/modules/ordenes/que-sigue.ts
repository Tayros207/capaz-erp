import { formatearSoles, type PedidoCompletoDto } from '@capaz/shared';
import type { TonoDePaso } from '../../shared/ui/siguiente-paso.tsx';
import { formatearDia } from './logica.ts';

// Qué le toca a un pedido, dicho para quien no conoce los estados. Lógica pura.

export type QueSigue = { tono: TonoDePaso; titulo: string; texto: string };

type Pedido = Pick<PedidoCompletoDto, 'estado' | 'entregaEl' | 'atrasado'>;
/** Lo que falta cobrar, o `null` si no se sabe (sin acceso a Finanzas o sin deuda). */
type Saldo = number | null;

const EN_MARCHA: Record<'confirmado' | 'en_proceso' | 'listo', { titulo: string; texto: string }> = {
  confirmado: { titulo: 'El cliente ya aceptó', texto: 'Cuando empieces a trabajarlo, pásalo a «En proceso».' },
  en_proceso: { titulo: 'Se está trabajando', texto: 'Cuando esté terminado, márcalo como listo.' },
  listo: { titulo: 'Terminado: falta entregarlo', texto: 'Cuando el cliente lo reciba, márcalo como entregado.' },
};

function terminado(saldo: Saldo): QueSigue {
  if (saldo === null) return { tono: 'exito', titulo: 'Pedido entregado', texto: 'No hay nada más que hacer con el trabajo.' };
  if (saldo > 0) return { tono: 'aviso', titulo: `Entregado, pero falta cobrar ${formatearSoles(saldo)}`, texto: 'Cuando te paguen, anótalo.' };
  return { tono: 'exito', titulo: 'Entregado y pagado', texto: 'Este pedido está completo.' };
}

export function queSigueDelPedido(p: Pedido, saldo: Saldo): QueSigue {
  if (p.estado === 'cancelado') return { tono: 'neutro', titulo: 'Pedido cancelado', texto: 'No hay nada más que hacer. El motivo está más abajo.' };
  if (p.estado === 'entregado') return terminado(saldo);
  if (p.estado === 'borrador') {
    return { tono: 'accion', titulo: 'Todavía es un borrador', texto: 'Si el cliente ya aceptó, confírmalo: recibe su número. Si no, puedes seguir cambiándolo.' };
  }
  const base = EN_MARCHA[p.estado];
  if (!p.atrasado) return { tono: 'accion', ...base };
  return { tono: 'peligro', titulo: `Atrasado: se debía entregar el ${formatearDia(p.entregaEl)}`, texto: base.texto };
}
