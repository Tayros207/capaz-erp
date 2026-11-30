import { Icono } from '../icono.tsx';
import { unir } from '../unir.ts';
import { estadoDePaso } from './logica-navegacion.ts';

type Props = {
  /** Pasos en orden, p. ej. «Borrador», «Confirmado», «Entregado». */
  pasos: string[];
  /** Índice del paso en que está el documento. */
  actual: number;
  etiqueta?: string;
};

export function BarraDeEstado({ pasos, actual, etiqueta = 'Estado del documento' }: Props) {
  return (
    <nav aria-label={etiqueta}>
      {/* Un recorrido, no botones: círculos unidos por una línea; el paso actual resalta. */}
      <ol className="flex w-full items-start">
        {pasos.map((paso, i) => {
          const estado = estadoDePaso(i, actual);
          return (
            <li key={paso} aria-current={estado === 'actual' ? 'step' : undefined} className="relative flex min-w-0 flex-1 flex-col items-center gap-1 px-1 text-center">
              {i > 0 ? <span aria-hidden="true" className={unir('absolute top-3.5 right-1/2 h-0.5 w-full -translate-y-1/2', estado === 'pendiente' ? 'bg-borde' : 'bg-exito')} /> : null}
              <span
                aria-hidden="true"
                className={unir(
                  'relative z-10 grid size-7 place-items-center rounded-full border-2 text-xs font-semibold',
                  estado === 'actual' && 'border-accion bg-accion text-accion-texto ring-4 ring-accion/20',
                  estado === 'hecho' && 'border-exito bg-exito text-texto-inverso',
                  estado === 'pendiente' && 'border-borde-fuerte bg-superficie text-texto-suave',
                )}
              >
                {estado === 'hecho' ? <Icono nombre="check" className="size-4" /> : i + 1}
              </span>
              <span className={unir('text-xs leading-tight sm:text-sm', estado === 'actual' ? 'font-semibold text-texto' : 'text-texto-suave')}>{paso}</span>
              <span className="sr-only">{estado === 'hecho' ? ' (hecho)' : estado === 'actual' ? ' (paso actual)' : ' (pendiente)'}</span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
