import { CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router';
import type { LecturaDelMes } from '@capaz/shared';
import { unir } from '../../../shared/ui/unir.ts';

const ICONOS = { info: Info, aviso: TriangleAlert, exito: CircleCheck } as const;
const COLORES = { info: 'text-info', aviso: 'text-aviso', exito: 'text-exito' } as const;
const DESTINOS: Record<NonNullable<LecturaDelMes['destino']>, { texto: string; ruta: (mes: string) => string }> = {
  ventas: { texto: 'Anotar ventas', ruta: (mes) => `/comprobantes?ver=ventas&mes=${mes}` },
  compras: { texto: 'Anotar compras', ruta: (mes) => `/comprobantes?ver=compras&mes=${mes}` },
  politica: { texto: 'Ver ajustes', ruta: () => '/m/registro/ajustes' },
  empresa: { texto: 'Anotar el RUC', ruta: () => '/ajustes/empresa' },
};

/** Lo que dicen los números, en palabras, y a dónde ir si hay algo que hacer. */
export function LecturasDelMes({ lecturas, mes }: { lecturas: readonly LecturaDelMes[]; mes: string }) {
  if (lecturas.length === 0) return null;
  return (
    <section aria-labelledby="tributos-lecturas" className="flex flex-col gap-3">
      <h2 id="tributos-lecturas" className="font-titulo text-lg font-semibold text-texto">Qué dicen tus números</h2>
      <ul className="m-0 grid list-none gap-3 p-0 md:grid-cols-2">
        {lecturas.map((l) => {
          const Icono = ICONOS[l.tono];
          const destino = l.destino ? DESTINOS[l.destino] : null;
          return (
            <li key={l.clave} className="flex min-w-0 gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
              <Icono aria-hidden className={unir('mt-0.5 size-5 shrink-0', COLORES[l.tono])} />
              <div className="flex min-w-0 flex-col gap-1 text-sm">
                <h3 className="font-semibold break-words text-texto">{l.titulo}</h3>
                <p className="break-words text-texto-suave">{l.texto}</p>
                {destino ? <Link to={destino.ruta(mes)} className="inline-flex min-h-11 items-center self-start font-medium text-accion underline sm:min-h-0">{destino.texto}</Link> : null}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
