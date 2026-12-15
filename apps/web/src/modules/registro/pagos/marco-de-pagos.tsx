import { NavLink, Outlet } from 'react-router';
import { unir } from '../../../shared/ui/unir.ts';
import { useConfigDePagos, usePermisosDePagos } from './use-pagos.ts';
import { AvisoDeUnSoloUsuario } from './piezas.tsx';

const ENLACES: ReadonlyArray<{ a: string; texto: string; fin?: boolean }> = [
  { a: '/m/registro/pagos', texto: 'Bandeja', fin: true },
  { a: '/m/registro/pagos/cuentas', texto: 'Proveedores y cuentas' },
  { a: '/m/registro/pagos/resumen', texto: 'Resumen' },
];

/** Las pantallas de pagos se reconocen entre sí con botones en fila (no con pestañas: las pestañas de Dinero ya están arriba). */
function Subnavegacion({ configurar }: { configurar: boolean }) {
  const enlaces = configurar ? [...ENLACES, { a: '/m/registro/pagos/ajustes', texto: 'Ajustes de pagos' }] : ENLACES;
  return (
    <nav aria-label="Pantallas de pagos" className="-mx-1 flex gap-2 overflow-x-auto px-1 py-1 sm:flex-wrap sm:overflow-visible">
      {enlaces.map((e) => (
        <NavLink
          key={e.a}
          to={e.a}
          end={e.fin}
          className={({ isActive }) =>
            unir(
              'inline-flex min-h-(--alto-control) shrink-0 items-center rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-colors duration-150',
              isActive ? 'border-accion bg-accion text-accion-texto' : 'border-borde bg-superficie text-texto hover:border-borde-fuerte hover:bg-superficie-alta',
            )
          }
        >
          {e.texto}
        </NavLink>
      ))}
    </nav>
  );
}

/** Marco de todas las pantallas de pagos: sus enlaces y, si la empresa lo activó, el aviso permanente del modo de un solo usuario. */
export function MarcoDePagos() {
  const permisos = usePermisosDePagos();
  const config = useConfigDePagos();
  return (
    <div className="flex flex-col gap-4">
      <Subnavegacion configurar={permisos.configurar} />
      {config.data?.unSoloUsuario ? <AvisoDeUnSoloUsuario /> : null}
      <Outlet />
    </div>
  );
}
