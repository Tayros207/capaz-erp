import type { Yo } from '@capaz/shared';
import { Link } from 'react-router';
import { accionesNuevas } from '../../app/carcasa/acciones-nuevas.ts';
import { FONDO_DE_ACENTO } from '../../app/carcasa/acento.ts';
import { IconoDeAccion } from '../../app/carcasa/icono-de-accion.tsx';
import { unir } from '../../shared/ui/unir.ts';

/** Lo primero que ve quien entra: las tareas de cada día en botones grandes, sin tener que saber en qué módulo están. */
export function AccionesDeInicio({ yo }: { yo: Yo }) {
  const acciones = accionesNuevas(yo);
  if (acciones.length === 0) return null;
  return (
    <section aria-labelledby="que-hacer" className="flex flex-col gap-3">
      <h2 id="que-hacer" className="font-titulo text-lg font-semibold text-texto">¿Qué quieres hacer?</h2>
      <ul className="grid list-none grid-cols-2 gap-2 p-0 sm:gap-3 lg:grid-cols-4">
        {acciones.map((a) => (
          <li key={a.clave} className="flex">
            <Link to={a.ruta} className="flex flex-1 items-center gap-2 rounded-tarjeta border border-borde bg-superficie p-2 shadow-tarjeta transition duration-150 hover:-translate-y-0.5 hover:border-borde-fuerte hover:shadow-elevada sm:gap-3 sm:p-4">
              <span className={unir('grid size-9 shrink-0 sm:size-11 place-items-center rounded-tarjeta text-texto-inverso shadow-tarjeta', FONDO_DE_ACENTO[a.acento])}>
                <IconoDeAccion nombre={a.icono} />
              </span>
              <span className="flex min-w-0 flex-col leading-snug">
                <span className="text-sm font-semibold text-texto sm:text-[0.9375rem]">{a.nombre}</span>
                <span className="hidden text-xs text-texto-suave sm:block">{a.ayuda}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
