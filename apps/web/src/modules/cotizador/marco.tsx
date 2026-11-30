import { Layers, Package, PencilLine } from 'lucide-react';
import { Link, NavLink, useLocation } from 'react-router';
import { Esqueleto } from '../../shared/ui/esqueleto.tsx';
import { unir } from '../../shared/ui/unir.ts';

/** Las tres maneras de cotizar, explicadas: se elige aquí y no entre siete pestañas. */
const MANERAS = [
  { a: '/m/cotizador', titulo: 'Un producto de mi lista', texto: 'Eliges el producto y la cantidad.', Icono: Package },
  { a: '/m/cotizador/directa', titulo: 'Escribo yo el precio', texto: 'Una hoja en blanco, como en papel.', Icono: PencilLine },
  { a: '/m/cotizador/cuadro/nuevo', titulo: 'Trabajo con varias partes', texto: 'Papel, impresión y acabados: calcula el costo.', Icono: Layers },
] as const;

const PESTANA = '-mb-px inline-flex min-h-(--alto-control) shrink-0 items-center border-b-2 px-4 font-medium whitespace-nowrap';
const claseDePestana = (activa: boolean) => unir(PESTANA, activa ? 'border-accion text-texto' : 'border-transparent text-texto-suave hover:text-texto');

const OTRAS = [
  { a: '/m/cotizador/cotizaciones', texto: 'Cotizaciones hechas' },
  { a: '/m/cotizador/precios', texto: 'Lista de precios' },
  { a: '/m/cotizador/ajustes', texto: 'Ajustes' },
  { a: '/m/cotizador/taller', texto: 'Taller' },
] as const;

export function SeccionesDelCotizador() {
  const { pathname } = useLocation();
  const cotizando = MANERAS.some((m) => m.a === pathname);
  return (
    <div className="flex flex-col gap-3">
      <nav aria-label="Secciones del Cotizador" className="flex gap-1 overflow-x-auto border-b border-borde-fuerte sm:flex-wrap sm:overflow-visible">
        <Link to="/m/cotizador" aria-current={cotizando ? 'page' : undefined} className={claseDePestana(cotizando)}>Cotizar</Link>
        {OTRAS.map((o) => <NavLink key={o.a} to={o.a} className={({ isActive }) => claseDePestana(isActive)}>{o.texto}</NavLink>)}
      </nav>
      {cotizando ? (
        <nav aria-label="¿Qué vas a cotizar?" className="grid gap-2 sm:grid-cols-3">
          {MANERAS.map(({ a, titulo, texto, Icono }) => {
            const elegida = a === pathname;
            return (
              <Link key={a} to={a} aria-current={elegida ? 'true' : undefined}
                className={unir('flex items-center gap-3 rounded-tarjeta border-2 p-3 transition-colors duration-150', elegida ? 'border-accion bg-accion/[0.07]' : 'border-borde bg-superficie hover:border-borde-fuerte')}>
                <span className={unir('grid size-10 shrink-0 place-items-center rounded-control', elegida ? 'bg-accion text-accion-texto' : 'bg-superficie-alta text-texto-suave')}>
                  <Icono aria-hidden className="size-5" />
                </span>
                <span className="flex min-w-0 flex-col leading-snug">
                  <span className="font-semibold text-texto">{titulo}</span>
                  <span className="text-xs text-texto-suave">{texto}</span>
                </span>
              </Link>
            );
          })}
        </nav>
      ) : null}
    </div>
  );
}

export function Cargando({ etiqueta }: { etiqueta: string }) {
  return (
    <div aria-busy="true" aria-label={etiqueta} className="flex flex-col gap-2">
      <Esqueleto className="h-12" />
      <Esqueleto className="h-12" />
      <Esqueleto className="h-12" />
    </div>
  );
}
