import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { puede } from '../../shared/sesion/sesion.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { cargarApuntes, cargarHoy, type FiltroDeApuntes } from './api-apuntes.ts';
import { CLAVE_AGENDA, CLAVE_APUNTES } from './acciones-de-apuntes.ts';
import { areasDeLaAgenda, cargarAgenda } from './consultas.ts';
import { masDias } from './logica.ts';
import { tarjetaDeApunte, tarjetaDeEvento, type TarjetaDeTrabajo } from './logica-tarjetas.ts';

/** Cada cuánto se vuelve a pedir el tablero mientras la pestaña está a la vista. Al volver a ella se pide de inmediato. */
export const REFRESCO_DE_LA_AGENDA_EN_MS = 15_000;

export type VistaDeTrabajo = 'hoy' | 'semana' | 'sin-fecha';

const REFRESCO = { refetchOnWindowFocus: true, refetchIntervalInBackground: false, staleTime: 5_000, refetchInterval: REFRESCO_DE_LA_AGENDA_EN_MS } as const;

/** El día de hoy en la empresa, según el servidor (no el reloj del navegador). Se vuelve a pedir cada minuto para pasar de día solo. */
export function useHoyDeLaEmpresa(): string | undefined {
  return useQuery({ queryKey: [...CLAVE_AGENDA, 'hoy'], queryFn: cargarHoy, refetchOnWindowFocus: true, refetchInterval: 60_000, staleTime: 30_000 }).data;
}

/** Qué se pide de cada fuente según la vista: el rango de apuntes y el de lo que ya sabe el ERP (si lo hay). */
export function rangoDeLaVista(vista: VistaDeTrabajo, hoy: string, lunes: string): { apuntes: FiltroDeApuntes; erp: { desde: string; hasta: string } | null } {
  if (vista === 'hoy') return { apuntes: { desde: hoy, hasta: hoy, incluirAtrasados: true, hechos: 'todos' }, erp: { desde: hoy, hasta: hoy } };
  if (vista === 'semana') return { apuntes: { desde: lunes, hasta: masDias(lunes, 6), hechos: 'todos' }, erp: { desde: lunes, hasta: masDias(lunes, 6) } };
  return { apuntes: { sinFecha: true, hechos: 'no' }, erp: null };
}

/** Lo que se ve en una vista: las tarjetas (ERP y apuntes juntos) y qué falló o quedó corto. */
export function useTableroDeTrabajo(vista: VistaDeTrabajo, hoy: string | undefined, lunes: string) {
  const yo = useYo();
  const areas = yo ? areasDeLaAgenda(yo) : { ordenes: false, registro: false, crm: false };
  const verApuntes = !!yo && puede(yo, 'agenda:ver');
  const rango = hoy ? rangoDeLaVista(vista, hoy, lunes) : null;
  const apuntes = useQuery({ queryKey: [...CLAVE_APUNTES, rango?.apuntes], queryFn: () => cargarApuntes(rango!.apuntes), enabled: !!rango && verApuntes, placeholderData: keepPreviousData, ...REFRESCO });
  const erp = useQuery({
    queryKey: [...CLAVE_AGENDA, 'erp', rango?.erp, hoy, areas],
    queryFn: () => cargarAgenda(areas, rango!.erp!.desde, rango!.erp!.hasta, hoy!),
    enabled: !!rango?.erp && !!yo,
    placeholderData: keepPreviousData,
    ...REFRESCO,
  });
  // En «Hoy» entra también lo atrasado del ERP; en la semana, solo lo de sus días.
  const delErp = vista === 'hoy' ? [...(erp.data?.eventos ?? []), ...(erp.data?.atrasados ?? [])] : (erp.data?.eventos ?? []);
  const tarjetas: TarjetaDeTrabajo[] = [...(apuntes.data?.items ?? []).map(tarjetaDeApunte), ...delErp.map(tarjetaDeEvento)];
  return {
    tarjetas,
    cargando: !hoy || (verApuntes && apuntes.isPending) || (!!rango?.erp && erp.isPending),
    errorDeApuntes: apuntes.error,
    reintentar: () => { void apuntes.refetch(); void erp.refetch(); },
    sinCargar: erp.data?.sinCargar ?? [],
    hayMas: !!apuntes.data?.hayMas || !!erp.data?.hayMas,
    puedeEditar: !!yo && puede(yo, 'agenda:editar'),
    yo: yo ? { usuarioId: yo.usuario.id, rol: yo.empresa?.rol ?? null } : null,
  };
}
