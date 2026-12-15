import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import type { EtapaDePedidoDto, PedidoDeListaDto } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { ZONA_POR_DEFECTO } from '../../shared/formato/fechas.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { notificar } from '../../shared/ui/notificar.ts';
import { cambiarEtapaDePedido, listarEtapas, listarMiembros, listarPedidos } from './api.ts';
import { refrescarPedidos, cargarAbiertos } from './acciones.ts';
import { CLAVE_ETAPAS, CLAVE_PRODUCCION } from './claves.ts';
import { diaEnZona, mensajeDeRechazo } from './logica.ts';
import { equipoConMigo, esEntregadoReciente, pedidoMovido, type PersonaDeEquipo } from './logica-produccion.ts';

// Lo que el tablero de producción pide al servidor y cómo se mantiene al día: se refresca solo cada pocos segundos y al volver
// a la pestaña, y una tarjeta que se mueve se pinta en su sitio nuevo de inmediato (vuelve si el servidor la rechaza).

/** Cada cuánto se vuelve a pedir el tablero mientras la pestaña está a la vista. */
export const REFRESCO_DEL_TABLERO_EN_MS = 15_000;
const PAGINAS_DE_ENTREGADOS = 3;

export type PedidosDeProduccion = { items: PedidoDeListaDto[]; hayMas: boolean };

/** Los entregados de los últimos días (el listado va por fecha de alta, así que se miran las 300 altas más recientes). */
async function cargarEntregadosRecientes(hoy: string): Promise<PedidoDeListaDto[]> {
  const items: PedidoDeListaDto[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < PAGINAS_DE_ENTREGADOS; i++) {
    const pagina = datosOError(await listarPedidos({ estado: 'entregado', limite: 100 }, cursor));
    items.push(...pagina.items.filter((p) => esEntregadoReciente(p, hoy, ZONA_POR_DEFECTO)));
    if (!pagina.siguiente) break;
    cursor = pagina.siguiente;
  }
  return items;
}

export async function cargarProduccion(hoy: string): Promise<PedidosDeProduccion> {
  const [abiertos, entregados] = await Promise.all([cargarAbiertos(), cargarEntregadosRecientes(hoy)]);
  return { items: [...abiertos.items, ...entregados], hayMas: abiertos.hayMas };
}

/** Las etapas activas; la primera vez que alguien las pide, el servidor crea las de partida. */
export async function cargarEtapas(): Promise<EtapaDePedidoDto[]> {
  return datosOError(await listarEtapas()).items;
}

/** Quién es quién para nombrar responsables: los miembros que esta persona puede ver, más ella misma. Sin permiso para la lista, solo ella. */
export function useEquipo(): PersonaDeEquipo[] {
  const yo = useYo();
  const miembros = useQuery({ queryKey: ['miembros', 'para-responsable'], queryFn: async () => datosOError(await listarMiembros()).miembros, retry: false });
  const propio = yo ? { id: yo.usuario.id, nombre: yo.usuario.nombre } : null;
  return equipoConMigo((miembros.data ?? []).map((m) => ({ id: m.personaId, nombre: m.nombre })), propio);
}

/** El día de hoy en la zona de la empresa; si el tablero queda abierto de un día para otro, cambia solo. */
export function useDiaDeHoy(): string {
  const [hoy, setHoy] = useState(() => diaEnZona(new Date(), ZONA_POR_DEFECTO));
  useEffect(() => {
    const t = setInterval(() => setHoy(diaEnZona(new Date(), ZONA_POR_DEFECTO)), 60_000);
    return () => clearInterval(t);
  }, []);
  return hoy;
}

/** Las etapas y los pedidos del tablero, siempre al día, y la acción de mover una tarjeta. */
export function useProduccion(hoy: string) {
  const consultas = useQueryClient();
  const moviendo = useRef(0);
  const refresco = { refetchOnWindowFocus: true, refetchIntervalInBackground: false, staleTime: 5_000 } as const;
  const etapas = useQuery({ queryKey: CLAVE_ETAPAS, queryFn: cargarEtapas, ...refresco, refetchInterval: REFRESCO_DEL_TABLERO_EN_MS * 4 });
  // Con una tarjeta en vuelo no se vuelve a pedir: la respuesta podría pisar el sitio al que se la llevó.
  const pedidos = useQuery({
    queryKey: [...CLAVE_PRODUCCION, hoy],
    queryFn: () => cargarProduccion(hoy),
    ...refresco,
    refetchInterval: () => (moviendo.current > 0 ? false : REFRESCO_DEL_TABLERO_EN_MS),
    placeholderData: keepPreviousData,
  });

  const cambiarEnCache = (id: string, cambio: (p: PedidoDeListaDto) => PedidoDeListaDto) =>
    consultas.setQueriesData<PedidosDeProduccion>({ queryKey: CLAVE_PRODUCCION }, (d) => d && { ...d, items: d.items.map((p) => (p.id === id ? cambio(p) : p)) });

  async function mover(pedido: PedidoDeListaDto, destino: EtapaDePedidoDto): Promise<boolean> {
    moviendo.current++;
    try {
      await consultas.cancelQueries({ queryKey: CLAVE_PRODUCCION });
      cambiarEnCache(pedido.id, (p) => pedidoMovido(p, destino, new Date().toISOString()));
      const r = await cambiarEtapaDePedido(pedido.id, destino.id);
      if (r.ok && 'datos' in r) {
        notificar(`${r.datos.codigo}: ${destino.nombre}.`, 'exito');
        return true;
      }
      cambiarEnCache(pedido.id, () => pedido);
      if ('error' in r) notificar(mensajeDeRechazo(r.error.codigo, r.error.mensaje), 'error');
      return false;
    } finally {
      moviendo.current--;
      // Pase lo que pase se vuelve a pedir: así la tarjeta queda como la tiene el servidor (si otra persona la movió antes, se ve).
      await refrescarPedidos();
    }
  }

  return { etapas, pedidos, mover };
}
