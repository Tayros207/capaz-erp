import type { ReactNode } from 'react';
import type { TarjetaDeTrabajo } from './logica-tarjetas.ts';

/** Una lista vertical de tarjetas con título y cantidad; sin tarjetas muestra `vacio`. */
export function ListaDeTarjetas({ titulo, tarjetas, vacio, tono = 'normal', tarjeta }: {
  titulo: string;
  tarjetas: readonly TarjetaDeTrabajo[];
  vacio?: ReactNode;
  tono?: 'normal' | 'peligro';
  tarjeta: (t: TarjetaDeTrabajo) => ReactNode;
}) {
  if (tarjetas.length === 0 && !vacio) return null;
  return (
    <section aria-label={titulo} className="flex flex-col gap-2">
      <h2 className={`font-titulo text-base font-semibold ${tono === 'peligro' ? 'text-peligro' : 'text-texto'}`}>{titulo} <span className="font-normal text-texto-suave">({tarjetas.length})</span></h2>
      {tarjetas.length === 0 ? <p className="text-sm text-texto-suave">{vacio}</p> : (
        <ul className="flex list-none flex-col gap-2 p-0">
          {tarjetas.map((t) => <li key={t.clave} className="rounded-control border border-borde bg-superficie p-3 shadow-sutil">{tarjeta(t)}</li>)}
        </ul>
      )}
    </section>
  );
}
