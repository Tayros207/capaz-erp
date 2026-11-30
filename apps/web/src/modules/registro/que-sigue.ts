import { formatearSoles, type DeudaDto } from '@capaz/shared';
import type { TonoDePaso } from '../../shared/ui/siguiente-paso.tsx';
import { formatearDia } from './logica.ts';

// Qué le toca a una deuda, en palabras de todos los días. Lógica pura.

type Deuda = Pick<DeudaDto, 'tipo' | 'estado' | 'vencida' | 'venceEn' | 'saldoCentimos' | 'contactoNombre'>;

export function queSigueDeLaDeuda(d: Deuda): { tono: TonoDePaso; titulo: string; texto: string } {
  const cobrar = d.tipo === 'por_cobrar';
  if (d.estado === 'anulada') return { tono: 'neutro', titulo: 'Deuda anulada', texto: 'Ya no cuenta. No hay nada más que hacer.' };
  if (d.saldoCentimos === 0) return { tono: 'exito', titulo: 'Pagada por completo', texto: 'No queda nada pendiente.' };
  const monto = formatearSoles(d.saldoCentimos);
  const titulo = cobrar ? `${d.contactoNombre} te debe ${monto}` : `Debes ${monto} a ${d.contactoNombre}`;
  const accion = cobrar ? 'Cuando te pague, todo o una parte, anótalo aquí.' : 'Cuando le pagues, todo o una parte, anótalo aquí.';
  const vence = d.venceEn ? ` ${d.vencida ? 'Venció' : 'Vence'} el ${formatearDia(d.venceEn)}.` : '';
  return { tono: d.vencida ? 'peligro' : 'aviso', titulo, texto: `${accion}${vence}` };
}
