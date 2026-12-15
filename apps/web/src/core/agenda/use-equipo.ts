import { useQuery } from '@tanstack/react-query';
import { datosOError } from '../../shared/api/consultas.ts';
import { llamar } from '../../shared/api/herramientas.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';

export type PersonaDeEquipo = { id: string; nombre: string };

/** A quién se puede dar un apunte: los miembros que esta persona puede ver y, siempre, ella misma. La lista exige su propio permiso. */
export function useEquipo(): PersonaDeEquipo[] {
  const yo = useYo();
  const miembros = useQuery({ queryKey: ['miembros', 'para-responsable'], queryFn: async () => datosOError(await llamar('miembros_listar', {})).miembros, retry: false });
  const lista = (miembros.data ?? []).map((m) => ({ id: m.personaId, nombre: m.nombre }));
  return yo && !lista.some((m) => m.id === yo.usuario.id) ? [{ id: yo.usuario.id, nombre: yo.usuario.nombre }, ...lista] : lista;
}
