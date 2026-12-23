import type { Yo } from '@capaz/shared';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { IconoMenu } from '../../app/carcasa/iconos-menu.tsx';
import { accesoA } from '../../shared/sesion/acceso.ts';
import { puede } from '../../shared/sesion/sesion.ts';

/** El acceso directo al análisis de tributos, para quien puede ver los reportes de Finanzas de toda la empresa. */
export function CuantoMeTocaPagar({ yo }: { yo: Yo }) {
  const acceso = accesoA(yo, 'registro');
  if (!acceso || acceso.alcance === 'propios' || !puede(yo, 'registro:reportes')) return null;
  return (
    <Link to="/tributos" className="flex min-h-14 items-center gap-3 rounded-tarjeta border border-accion/40 bg-accion/10 p-3 shadow-sutil transition duration-150 hover:border-accion hover:shadow-elevada">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accion text-accion-texto"><IconoMenu nombre="tributos" /></span>
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="font-titulo font-semibold text-texto">¿Cuánto me toca pagar?</span>
        <span className="text-sm text-texto-suave">IGV y renta del mes, estimados y proyectados</span>
      </span>
      <ChevronRight aria-hidden className="size-5 shrink-0 text-texto-suave" />
    </Link>
  );
}
