import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router';
import { unir } from './unir.ts';

export type EnlaceDeSeccion = { a: string; texto: string; fin?: boolean };

/** Fila de enlaces entre las secciones de un módulo; en móvil se desplaza en horizontal y, desde tableta, pasa a otra línea (ninguna queda escondida). */
export function NavegacionDeSeccion({ etiqueta, secciones }: { etiqueta: string; secciones: EnlaceDeSeccion[] }) {
  const fila = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  // En el celular la fila se desplaza: la sección en la que se está queda al centro, no fuera de la pantalla.
  useEffect(() => {
    const nav = fila.current;
    const activa = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !activa) return;
    nav.scrollLeft += activa.getBoundingClientRect().left - nav.getBoundingClientRect().left - (nav.clientWidth - activa.offsetWidth) / 2;
  }, [pathname, secciones.length]);
  return (
    <nav ref={fila} aria-label={etiqueta} className="flex overflow-x-auto sm:gap-1 border-b border-borde-fuerte sm:flex-wrap sm:overflow-visible">
      {secciones.map((s) => (
        <NavLink
          key={s.a}
          to={s.a}
          end={s.fin}
          className={({ isActive }) =>
            unir(
              '-mb-px inline-flex min-h-(--alto-control) shrink-0 items-center border-b-2 px-2 font-medium whitespace-nowrap sm:px-4',
              isActive ? 'border-accion text-texto' : 'border-transparent text-texto-suave hover:text-texto',
            )
          }
        >
          {s.texto}
        </NavLink>
      ))}
    </nav>
  );
}
