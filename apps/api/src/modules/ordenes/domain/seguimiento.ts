// Lo que ve el cliente en el enlace de seguimiento. Es una LISTA BLANCA: en qué va, para cuándo y qué pidió. Nunca precios,
// saldos, notas internas, responsable ni datos del cliente.
import type { EstadoDePedido } from '@capaz/shared';
import { cantidadLegible, logoPermitido } from '../../../core/publico/enlace.js';
import { codigoDePedido } from './pedido.js';

export const PASOS_DE_SEGUIMIENTO = [
  { estado: 'confirmado', nombre: 'Recibido', frase: 'Recibimos tu pedido.' },
  { estado: 'en_proceso', nombre: 'En producción', frase: 'Estamos trabajando en tu pedido.' },
  { estado: 'listo', nombre: 'Listo', frase: 'Tu pedido está listo.' },
  { estado: 'entregado', nombre: 'Entregado', frase: 'Tu pedido ya fue entregado.' },
] as const satisfies ReadonlyArray<{ estado: EstadoDePedido; nombre: string; frase: string }>;

/** Se comparte desde que está confirmado; un borrador todavía no es un pedido y un cancelado no se comparte de nuevo. */
export function motivoParaNoCompartir(estado: EstadoDePedido): string | null {
  if (estado === 'borrador') return 'Confirma el pedido antes de compartirlo: un borrador todavía puede cambiar.';
  if (estado === 'cancelado') return 'El pedido está cancelado: no se puede compartir.';
  return null;
}

export type EntradaDeSeguimiento = {
  empresa: { razonSocial: string | null; telefono: string | null; direccionFiscal: string | null; logoDataUrl: string | null } | null;
  /** El nombre de la organización: se usa si no hay razón social. */
  nombre: string | null;
  pedido: { serie: string | null; anio: number | null; numero: number | null; estado: string; entregaEl: string | null };
  lineas: ReadonlyArray<{ descripcion: string; unidad: string; cantidadMilesimas: number }>;
};

export type DetalleDeSeguimiento = {
  empresa: { razonSocial: string; telefono: string | null; direccion: string | null; logo: string | null };
  codigo: string;
  /** Posición en `PASOS_DE_SEGUIMIENTO`; `null` si el pedido se canceló. */
  paso: number | null;
  entregaEl: string | null;
  lineas: Array<{ descripcion: string; cantidad: string }>;
};

const texto = (v: string | null | undefined): string => v?.trim() ?? '';

/** Cada campo de salida se copia por su nombre: lo que no se nombra aquí no sale. `null` si el pedido no se puede mostrar. */
export function armarSeguimiento(e: EntradaDeSeguimiento): DetalleDeSeguimiento | null {
  if (e.pedido.estado === 'borrador') return null;
  const paso = PASOS_DE_SEGUIMIENTO.findIndex((p) => p.estado === e.pedido.estado);
  const emp = e.empresa;
  return {
    empresa: {
      razonSocial: texto(emp?.razonSocial) || texto(e.nombre) || 'Empresa',
      telefono: texto(emp?.telefono) || null,
      direccion: texto(emp?.direccionFiscal) || null,
      logo: logoPermitido(emp?.logoDataUrl),
    },
    codigo: codigoDePedido(e.pedido.serie, e.pedido.anio, e.pedido.numero),
    paso: paso === -1 ? null : paso,
    entregaEl: e.pedido.entregaEl,
    lineas: e.lineas.map((l) => ({ descripcion: l.descripcion, cantidad: cantidadLegible(l.cantidadMilesimas, l.unidad) })),
  };
}
