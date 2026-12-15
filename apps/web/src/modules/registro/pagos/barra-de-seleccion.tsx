import type { ReactNode } from 'react';
import { formatearSoles } from '@capaz/shared';
import { Boton } from '../../../shared/ui/boton.tsx';

type Props = { cantidad: number; totalCentimos: number; alLimpiar: () => void; children: ReactNode };

/** Barra fija al pie con lo elegido y sus acciones (mismo lugar que la barra de guardar de Pedidos: sobre la barra del celular). */
export function BarraDeSeleccion({ cantidad, totalCentimos, alLimpiar, children }: Props) {
  if (cantidad === 0) return null;
  return (
    <div
      role="region"
      aria-label="Acciones sobre lo elegido"
      className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex flex-col gap-2 border-t border-borde bg-superficie/95 py-3 pr-20 pl-4 shadow-elevada backdrop-blur md:bottom-0 md:-mx-6 md:flex-row md:items-center md:justify-between md:pr-24 md:pl-6"
    >
      <p className="text-sm font-medium text-texto" role="status">
        {cantidad} {cantidad === 1 ? 'elegido' : 'elegidos'} · <span className="tabular-nums">{formatearSoles(totalCentimos)}</span>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {children}
        <Boton variante="fantasma" onClick={alLimpiar}>Quitar selección</Boton>
      </div>
    </div>
  );
}
