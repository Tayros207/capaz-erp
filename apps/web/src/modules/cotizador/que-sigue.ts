import type { CotizacionCompletaDto } from '@capaz/shared';
import type { TonoDePaso } from '../../shared/ui/siguiente-paso.tsx';

/** Qué le toca a una cotización, en palabras de todos los días. */
export const QUE_SIGUE_DE_COTIZACION: Readonly<Record<CotizacionCompletaDto['estado'], { tono: TonoDePaso; titulo: string; texto: string }>> = {
  borrador: { tono: 'accion', titulo: 'Todavía es un borrador', texto: 'Revisa las líneas y emítela para poder enviarla al cliente.' },
  emitida: { tono: 'accion', titulo: 'Lista para enviar', texto: 'Mándasela al cliente. Si ya te dijo que sí, pulsa «Aceptar».' },
  enviada: { tono: 'aviso', titulo: 'Esperando la respuesta del cliente', texto: 'Si te dice que sí, pulsa «Aceptar». Si dice que no, márcalo como rechazada en «Más».' },
  aceptada: { tono: 'exito', titulo: 'El cliente aceptó', texto: 'Abajo ves en qué quedó el trabajo.' },
  rechazada: { tono: 'neutro', titulo: 'El cliente no aceptó', texto: 'Para intentarlo de nuevo, crea una nueva versión o duplícala desde «Más».' },
  anulada: { tono: 'neutro', titulo: 'Cotización anulada', texto: 'Ya no se usa. Puedes duplicarla desde «Más».' },
};
