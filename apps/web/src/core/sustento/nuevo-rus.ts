import { useQuery } from '@tanstack/react-query';
import type { Regimen } from '@capaz/shared';
import { clienteDeConsultas } from '../../shared/api/cliente-de-consultas.ts';
import { datosOError } from '../../shared/api/consultas.ts';
import { llamar } from '../../shared/api/herramientas.ts';
import { accesoA } from '../../shared/sesion/acceso.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { verComercial } from '../clientes/api-ampliados.ts';
import { CLAVE_CLIENTES } from '../clientes/claves.ts';

// Lo que hay que saber de un proveedor y de la empresa para decir qué vale una boleta. Lo usan Compras y Comprobantes.

/** La misma consulta que la ficha comercial: al cambiarla allá, aquí se entera. */
const consultaComercial = (contactoId: string) => ({ queryKey: [...CLAVE_CLIENTES, 'comercial', contactoId], queryFn: async () => datosOError(await verComercial(contactoId)), staleTime: 60_000 });

/** ¿El proveedor está marcado como Nuevo RUS? `false` también si no se pudo leer: nunca se promete un gasto que no se comprobó. */
export async function esProveedorNuevoRus(contactoId: string | null | undefined): Promise<boolean> {
  if (!contactoId) return false;
  try {
    return (await clienteDeConsultas.fetchQuery(consultaComercial(contactoId))).esNuevoRus;
  } catch {
    return false;
  }
}

export function useProveedorNuevoRus(contactoId: string | null | undefined, activo = true): boolean {
  const q = useQuery({ ...consultaComercial(contactoId ?? ''), enabled: activo && !!contactoId });
  return q.data?.esNuevoRus ?? false;
}

/** El régimen de la empresa, o `null` si la persona no entra a Finanzas o todavía carga: entonces no se afirma nada de la renta. */
export function useRegimen(): Regimen | null {
  const yo = useYo();
  const q = useQuery({ queryKey: ['registro', 'politica-fiscal'], queryFn: async () => datosOError(await llamar('politica_fiscal_ver', {})), staleTime: 60_000, enabled: accesoA(yo, 'registro') !== null });
  return q.data?.regimen ?? null;
}
