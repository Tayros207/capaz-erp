import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { DeudaDto } from '@capaz/shared';
import { buscarTrabajos } from './api.ts';
import { CLAVE_REGISTRO } from './claves.ts';
import { deudaConTrabajo, idsDePedidos, movimientoConTrabajo, pedidoDeLaDeuda, type Trabajos } from './logica-trabajos.ts';

const SIN_TRABAJOS: Trabajos = new Map();

/** El trabajo de esos pedidos. Sin permiso de pedidos (o si falla) queda vacío y las pantallas dicen lo de siempre. */
function useTrabajos(ids: ReadonlyArray<string | null | undefined>): Trabajos {
  const pedidos = idsDePedidos(ids);
  const consulta = useQuery({ queryKey: [...CLAVE_REGISTRO, 'trabajos', pedidos], queryFn: () => buscarTrabajos(pedidos), enabled: pedidos.length > 0, placeholderData: keepPreviousData });
  return consulta.data ?? SIN_TRABAJOS;
}

export function useMovimientosConTrabajo<T extends Parameters<typeof movimientoConTrabajo>[0]>(filas: readonly T[]): T[] {
  const trabajos = useTrabajos(filas.map((m) => m.deudaPedidoId));
  return filas.map((m) => movimientoConTrabajo(m, trabajos));
}

export function useDeudasConTrabajo<T extends DeudaDto>(deudas: readonly T[]): T[] {
  const trabajos = useTrabajos(deudas.map(pedidoDeLaDeuda));
  return deudas.map((d) => deudaConTrabajo(d, trabajos));
}
