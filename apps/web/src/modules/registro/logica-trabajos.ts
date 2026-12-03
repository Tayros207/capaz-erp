import type { DeudaDto, MovimientoDto, PedidoDeListaDto } from '@capaz/shared';

// Qué trabajo es una deuda de pedido. Su concepto solo dice «Pedido PED-…»; el trabajo está en las líneas del pedido y se
// lee al mostrar (así vale para los pedidos ya anotados y sigue a las correcciones). Lógica pura: `logica-trabajos.spec.ts`.

/** Por id de pedido, lo que hay que hacer. */
export type Trabajos = ReadonlyMap<string, string>;

/** El concepto que el sistema pone a la deuda de un pedido. Si alguien escribió otra cosa, esa vale. */
const SOLO_EL_PEDIDO = /^Pedido \S+$/;
const LARGO = 120;

/** La primera línea del pedido, corta, y cuántas más hay. `null` si el pedido no tiene líneas. */
export function textoDelTrabajo(p: Pick<PedidoDeListaDto, 'trabajo' | 'lineas'>): string | null {
  const texto = p.trabajo?.descripcion.replace(/\s+/g, ' ').trim();
  if (!texto) return null;
  const corto = texto.length > LARGO ? `${texto.slice(0, LARGO - 1).trimEnd()}…` : texto;
  return p.lineas > 1 ? `${corto} (+${p.lineas - 1} más)` : corto;
}

/** «500 volantes · Pedido PED-…» cuando el concepto solo nombra el pedido y se conoce el trabajo. */
export function conceptoConTrabajo(concepto: string, trabajo: string | undefined): string {
  return trabajo && SOLO_EL_PEDIDO.test(concepto.trim()) ? `${trabajo} · ${concepto.trim()}` : concepto;
}

type DeAbono = Pick<MovimientoDto, 'descripcion' | 'deudaConcepto'> & { deudaPedidoId?: string | null };

/** El abono con el trabajo en el concepto de su deuda. Los cobros importados («Cobro: …») ya lo dicen: no se repite. */
export function movimientoConTrabajo<T extends DeAbono>(m: T, trabajos: Trabajos): T {
  if (!m.deudaPedidoId || !m.deudaConcepto || /^Cobro:/.test(m.descripcion?.trim() ?? '')) return m;
  const concepto = conceptoConTrabajo(m.deudaConcepto, trabajos.get(m.deudaPedidoId));
  return concepto === m.deudaConcepto ? m : { ...m, deudaConcepto: concepto };
}

/** El id del pedido de una deuda, si nació de uno. */
export const pedidoDeLaDeuda = (d: Pick<DeudaDto, 'origenTipo' | 'origenId'>): string | null => (d.origenTipo === 'pedido' ? d.origenId : null);

/** La deuda con el trabajo en su concepto, solo para mostrar (al editar se usa la original). */
export function deudaConTrabajo<T extends Pick<DeudaDto, 'origenTipo' | 'origenId' | 'concepto'>>(d: T, trabajos: Trabajos): T {
  const id = pedidoDeLaDeuda(d);
  const concepto = id ? conceptoConTrabajo(d.concepto, trabajos.get(id)) : d.concepto;
  return concepto === d.concepto ? d : { ...d, concepto };
}

/** Los ids sin repetir ni vacíos, en orden estable (sirven de clave de la consulta). */
export const idsDePedidos = (ids: ReadonlyArray<string | null | undefined>): string[] => [...new Set(ids.filter((id): id is string => !!id))].sort();
