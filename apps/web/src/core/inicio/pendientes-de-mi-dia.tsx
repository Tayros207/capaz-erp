import { useState } from 'react';
import type { MiDiaDto } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { unir } from '../../shared/ui/unir.ts';
import { filtrosDisponibles, gruposFiltrados, TITULO_DE_GRUPO, type FiltroDeMiDia } from './mi-dia-logica.ts';
import { TarjetaDeMiDiaVista } from './tarjeta-mi-dia.tsx';

/** Cuántas tarjetas se ven de cada grupo antes de pedir el resto: suficiente para empezar sin abrumar. */
const A_LA_VISTA = 4;

type Grupo = MiDiaDto['grupos'][number];

function GrupoDePendientes({ g }: { g: Grupo }) {
  const [todo, setTodo] = useState(false);
  const visibles = todo ? g.tarjetas : g.tarjetas.slice(0, A_LA_VISTA);
  const ocultas = g.tarjetas.length - A_LA_VISTA;
  return (
    <section aria-labelledby={`mi-dia-${g.clave}`} className="flex flex-col gap-2">
      <h3 id={`mi-dia-${g.clave}`} className="flex items-center gap-2 font-titulo text-sm font-semibold tracking-wide text-texto-suave uppercase">
        {TITULO_DE_GRUPO[g.clave]}
        <span className="rounded-chip bg-superficie-alta px-1.5 py-0.5 text-xs text-texto tabular-nums">{g.tarjetas.length}</span>
      </h3>
      <ul className="grid list-none gap-3 p-0 md:grid-cols-2">
        {visibles.map((t) => <li key={t.clave} className="min-w-0"><TarjetaDeMiDiaVista t={t} /></li>)}
      </ul>
      {ocultas > 0 ? (
        <Boton className="self-center" aria-expanded={todo} onClick={() => setTodo(!todo)}>
          {todo ? 'Ver menos' : `Ver ${ocultas} más`}
        </Boton>
      ) : null}
    </section>
  );
}

/** Los pendientes, con filtros de un toque por clase de tarea. */
export function PendientesDeMiDia({ m }: { m: MiDiaDto }) {
  const [elegido, setElegido] = useState<FiltroDeMiDia>('todo');
  const filtros = filtrosDisponibles(m);
  // Si se resolvió lo último de un filtro, se vuelve a «Todo» en vez de dejar la lista vacía.
  const filtro = filtros.some((f) => f.clave === elegido) ? elegido : 'todo';
  return (
    <>
      {filtros.length > 0 ? (
        <div role="group" aria-label="Mostrar pendientes de" className="flex flex-wrap gap-2">
          {filtros.map((f) => (
            <button key={f.clave} type="button" aria-pressed={f.clave === filtro} onClick={() => setElegido(f.clave)}
              className={unir('inline-flex min-h-(--alto-control) cursor-pointer items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-colors duration-150',
                f.clave === filtro ? 'border-accion bg-accion text-accion-texto' : 'border-borde bg-superficie text-texto hover:border-borde-fuerte hover:bg-superficie-alta')}>
              {f.texto}
              <span className="text-xs tabular-nums opacity-75">{f.cuantas}</span>
            </button>
          ))}
        </div>
      ) : null}
      {gruposFiltrados(m, filtro).map((g) => <GrupoDePendientes key={`${filtro}-${g.clave}`} g={g} />)}
    </>
  );
}
