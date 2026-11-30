import type { TonoDePaso } from '../../shared/ui/siguiente-paso.tsx';
import type { EstadoDeCompra } from '@capaz/shared';

/** Qué le toca a una orden de compra, en palabras de todos los días. */
export const QUE_SIGUE_DE_COMPRA: Readonly<Record<EstadoDeCompra, { tono: TonoDePaso; titulo: string; texto: string }>> = {
  borrador: { tono: 'accion', titulo: 'Todavía es un borrador', texto: 'Revisa lo que vas a comprar y envíalo al proveedor.' },
  enviada: { tono: 'accion', titulo: 'Esperando la mercadería', texto: 'Cuando llegue, registra lo que recibiste.' },
  recibida_parcial: { tono: 'aviso', titulo: 'Llegó solo una parte', texto: 'Cuando llegue el resto, regístralo.' },
  recibida: { tono: 'exito', titulo: 'Todo recibido', texto: 'No falta nada de esta compra.' },
  cancelada: { tono: 'neutro', titulo: 'Orden cancelada', texto: 'No hay nada más que hacer.' },
};
