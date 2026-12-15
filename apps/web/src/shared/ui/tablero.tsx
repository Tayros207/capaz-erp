import { useId, useState, type ReactNode } from 'react';
import { CampoSelect } from './campo-select.tsx';
import { columnaVisible } from './logica-tablero.ts';
import { useArrastre, type Arrastre } from './use-arrastre.ts';
import { unir } from './unir.ts';

export type ColumnaDeTablero<T> = {
  id: string;
  titulo: string;
  resumen?: string;
  /** Lo que agrupa varias columnas (p. ej. el estado de una etapa): se escribe pequeño sobre el título. */
  grupo?: string;
  filas: readonly T[];
};

type Props<T> = {
  etiqueta: string;
  columnas: Array<ColumnaDeTablero<T>>;
  clave: (f: T) => string;
  tarjeta: (f: T) => ReactNode;
  vacio?: ReactNode;
  /** Con esto las tarjetas se arrastran de una columna a otra. */
  arrastre?: Arrastre<T>;
  /** Columna que se ve primero en pantalla angosta (si existe); sin ella, la primera con filas. */
  inicial?: string;
};

/** Columnas de tarjetas. Desde 640 px se ven lado a lado con desplazamiento horizontal; antes, una a la vez. */
export function Tablero<T>({ etiqueta, columnas, clave, tarjeta, vacio, arrastre, inicial }: Props<T>) {
  const a = useArrastre(arrastre);
  const idBase = useId();
  const [elegida, setElegida] = useState<string | null>(null);
  const visible = columnaVisible(columnas, elegida ?? inicial ?? null);
  return (
    <section aria-label={etiqueta} className="flex flex-col gap-3">
      <div className="sm:hidden">
        <CampoSelect etiqueta="Columna" value={visible} onChange={(e) => setElegida(e.target.value)}>
          {columnas.map((c) => (
            <option key={c.id} value={c.id}>{c.titulo} ({c.filas.length})</option>
          ))}
        </CampoSelect>
      </div>
      <div className="flex gap-3 sm:overflow-x-auto sm:pb-2">
        {columnas.map((c) => (
          <div key={c.id} role="group" aria-labelledby={`${idBase}-${c.id}`} {...a.deColumna(c.id)}
            className={unir('min-w-0 flex-1 flex-col gap-2 rounded-tarjeta border border-borde bg-superficie-alta/70 p-2 sm:flex', arrastre ? 'sm:min-w-44 sm:basis-52 sm:shrink-0' : 'sm:w-72 sm:min-w-72 sm:flex-none', c.id === visible ? 'flex' : 'hidden',
              a.admite(c.id) && 'border-2 border-dashed border-accion', a.encima === c.id && a.admite(c.id) && 'bg-accion/10')}>
            <header className="px-1 pt-1">
              {c.grupo ? <p className="text-xs font-medium tracking-wide text-texto-suave uppercase">{c.grupo}</p> : null}
              <h3 id={`${idBase}-${c.id}`} className="font-titulo text-sm font-semibold text-texto">{c.titulo} <span className="font-normal text-texto-suave">({c.filas.length})</span></h3>
              {c.resumen ? <p className="text-sm text-texto-suave">{c.resumen}</p> : null}
            </header>
            {c.filas.length === 0 ? (
              <div className="px-1 py-3 text-sm text-texto-suave">{vacio ?? 'Sin elementos'}</div>
            ) : (
              <ul className="flex flex-col gap-2">
                {c.filas.map((f) => (
                  <li key={clave(f)} {...a.deTarjeta(f, c.id)} className={unir('rounded-control border border-borde bg-superficie p-3 shadow-sutil transition-shadow hover:shadow-tarjeta', arrastre?.puedeArrastrar(f) && 'cursor-grab active:cursor-grabbing')}>{tarjeta(f)}</li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
