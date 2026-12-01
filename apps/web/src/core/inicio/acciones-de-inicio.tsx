import type { Yo } from '@capaz/shared';
import { Link } from 'react-router';
import { accionesNuevas } from '../../app/carcasa/acciones-nuevas.ts';
import { FONDO_DE_ACENTO } from '../../app/carcasa/acento.ts';
import { IconoDeAccion } from '../../app/carcasa/icono-de-accion.tsx';
import { unir } from '../../shared/ui/unir.ts';

/** Las tareas de cada día en una fila compacta, para quien prefiere tocar antes que escribir. */
export function AccionesDeInicio({ yo, sin = [] }: { yo: Yo; sin?: readonly string[] }) {
  const acciones = accionesNuevas(yo).filter((a) => !sin.includes(a.clave));
  if (acciones.length === 0) return null;
  return (
    <section aria-labelledby="que-hacer" className="flex flex-col gap-3">
      <h2 id="que-hacer" className="font-titulo text-lg font-semibold text-texto">¿Qué quieres hacer?</h2>
      <ul className="grid list-none grid-cols-2 gap-2 p-0 sm:flex sm:flex-wrap">
        {acciones.map((a) => (
          <li key={a.clave} className="flex">
            <Link to={a.ruta} title={a.ayuda} className="flex min-h-12 flex-1 items-center gap-2.5 rounded-full border border-borde bg-superficie py-1.5 pr-4 pl-1.5 text-sm font-semibold text-texto shadow-sutil transition duration-150 hover:-translate-y-0.5 hover:border-borde-fuerte hover:shadow-elevada">
              <span className={unir('grid size-9 shrink-0 place-items-center rounded-full text-texto-inverso', FONDO_DE_ACENTO[a.acento])}>
                <IconoDeAccion nombre={a.icono} />
              </span>
              <span className="min-w-0 leading-tight">{a.nombre}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
