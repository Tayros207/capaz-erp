import type { Yo } from '@capaz/shared';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { Plus } from 'lucide-react';
import { Link } from 'react-router';
import { unir } from '../../shared/ui/unir.ts';
import { accionesNuevas } from './acciones-nuevas.ts';
import { SUAVE_DE_ACENTO } from './acento.ts';
import { IconoDeAccion } from './icono-de-accion.tsx';

/** «Nuevo»: desde cualquier pantalla, las tareas de cada día a un toque. */
export function BotonNuevo({ yo }: { yo: Yo }) {
  const acciones = accionesNuevas(yo);
  if (acciones.length === 0) return null;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger aria-label="Nuevo: registrar algo"
        className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-control bg-accion px-2.5 text-sm font-semibold text-accion-texto shadow-sutil hover:brightness-110">
        <Plus aria-hidden className="size-4" />
        <span className="hidden sm:inline">Nuevo</span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content align="end" sideOffset={6} className="z-50 max-h-[80dvh] w-72 overflow-y-auto rounded-tarjeta border border-borde bg-superficie p-1.5 shadow-elevada">
          <DropdownMenu.Label className="px-2.5 py-1.5 text-xs font-medium text-texto-suave">¿Qué quieres hacer?</DropdownMenu.Label>
          {acciones.map((a) => (
            <DropdownMenu.Item key={a.clave} asChild>
              <Link to={a.ruta} className="flex cursor-pointer items-center gap-3 rounded-control px-2 py-2 text-texto outline-none data-[highlighted]:bg-superficie-alta">
                <span className={unir('grid size-9 shrink-0 place-items-center rounded-control', SUAVE_DE_ACENTO[a.acento])}><IconoDeAccion nombre={a.icono} /></span>
                <span className="flex min-w-0 flex-col leading-tight">
                  <span className="text-sm font-medium">{a.nombre}</span>
                  <span className="text-xs text-texto-suave">{a.ayuda}</span>
                </span>
              </Link>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
