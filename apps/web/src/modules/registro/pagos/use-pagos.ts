import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { datosOError } from '../../../shared/api/consultas.ts';
import { llamar } from '../../../shared/api/herramientas.ts';
import { useYo } from '../../../shared/sesion/use-yo.ts';
import { diaEnZona } from '../logica.ts';
import { CLAVE_CONFIG_DE_PAGOS, CLAVE_PAGOS } from './claves.ts';
import { verConfigDePagos } from './api.ts';
import { nombreDePersona } from './logica-historial.ts';
import { permisosDePagos, type PermisosDePagos } from './logica-pagos.ts';

// Ganchos compartidos por las pantallas de pagos.

export function usePermisosDePagos(): PermisosDePagos {
  return permisosDePagos(useYo());
}

/** La configuración de la empresa (límites, modo de un solo usuario). Sin permiso o sin conexión, simplemente no hay datos. */
export function useConfigDePagos() {
  return useQuery({ queryKey: CLAVE_CONFIG_DE_PAGOS, queryFn: async () => datosOError(await verConfigDePagos()), staleTime: 60_000 });
}

/** El día de hoy en la empresa, fijado al abrir la pantalla (el servidor decide el día real). */
export function useHoy(): string {
  const [hoy] = useState(() => diaEnZona(new Date()));
  return hoy;
}

/**
 * Quién es cada persona por su identificador. La lista de miembros solo la ve quien tiene permiso: si no, los nombres de los demás
 * salen como «Otra persona» (nunca el identificador).
 */
export function useNombreDePersona(): (id: string | null | undefined) => string {
  const yo = useYo();
  const miembros = useQuery({
    queryKey: [...CLAVE_PAGOS, 'miembros'],
    queryFn: async () => datosOError(await llamar('miembros_listar', {})).miembros,
    retry: false,
    staleTime: 5 * 60_000,
  });
  return (id) => nombreDePersona(id, yo?.usuario.id, miembros.data);
}
