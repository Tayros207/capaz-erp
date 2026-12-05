import type { ReactNode } from 'react';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { puedeAdministrar } from './logica.ts';

/** El servidor lo vuelve a comprobar en cada acción; aquí solo se evita mostrar una pantalla que no serviría. */
export function SoloAdministradores({ children }: { children: ReactNode }) {
  if (puedeAdministrar(useYo())) return children;
  return <EstadoVacio titulo="Solo para quien administra" descripcion="Pide al propietario o a un administrador de tu empresa que lo haga." icono="usuario" />;
}
