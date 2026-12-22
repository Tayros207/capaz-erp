import { Outlet } from 'react-router';
import { seccionesDe } from '../../shared/sesion/acceso.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { Esqueleto } from '../../shared/ui/esqueleto.tsx';
import { NavegacionDeSeccion } from '../../shared/ui/navegacion-de-seccion.tsx';
import { usePermisosDePersonal } from './acciones.ts';

const RAIZ = '/m/personal';
const PAGOS = '/m/personal/pagos';

/** Marco de Personal: la navegación entre sus secciones (las del manifiesto) y, debajo, la pantalla. «Pagos» solo la ve quien administra. */
export function MarcoDePersonal() {
  const yo = useYo();
  const { pagos } = usePermisosDePersonal();
  const secciones = seccionesDe(yo, 'personal')
    .filter((s) => pagos || s.ruta !== PAGOS)
    .map((s) => ({ a: s.ruta, texto: s.nombre, fin: s.ruta === RAIZ }));
  return (
    <div className="flex flex-col gap-4">
      {secciones.length > 1 ? <NavegacionDeSeccion etiqueta="Secciones de Personal" secciones={secciones} /> : null}
      <Outlet />
    </div>
  );
}

export function Cargando({ etiqueta }: { etiqueta: string }) {
  return (
    <div aria-busy="true" aria-label={etiqueta} className="flex flex-col gap-2">
      <Esqueleto className="h-12" />
      <Esqueleto className="h-12" />
      <Esqueleto className="h-12" />
    </div>
  );
}
