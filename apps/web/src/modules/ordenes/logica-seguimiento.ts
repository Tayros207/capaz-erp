import type { EnlaceDePedidoDto, EstadoDePedido, PedidoCompletoDto } from '@capaz/shared';
import { formatearFecha, formatearFechaHora } from '../../shared/formato/fechas.ts';

// Lógica pura de «Seguimiento para el cliente».

/** Se comparte desde que está confirmado; un borrador puede cambiar y un cancelado ya no. */
export const sePuedeCompartir = (estado: EstadoDePedido): boolean => estado !== 'borrador' && estado !== 'cancelado';

export const mensajeDeSeguimiento = (p: Pick<PedidoCompletoDto, 'codigo' | 'clienteNombre'>, url: string): string =>
  `Hola ${p.clienteNombre}, aquí puedes ver cómo va tu pedido ${p.codigo}:\n${url}`;

export function textoDeEnlace(e: Pick<EnlaceDePedidoDto, 'vistas' | 'ultimaVistaEn' | 'venceEn'>): string {
  // «Se abrió», no «lo abrió»: también cuenta la vista previa de un chat o abrirlo uno mismo.
  const vistas = e.vistas === 0 || !e.ultimaVistaEn ? 'Todavía no se ha abierto' : `Se abrió ${e.vistas === 1 ? '1 vez' : `${e.vistas} veces`}, la última el ${formatearFechaHora(e.ultimaVistaEn)}`;
  return `${vistas}. Sirve hasta el ${formatearFecha(e.venceEn)}.`;
}
