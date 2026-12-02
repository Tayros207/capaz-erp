import { useId } from 'react';
import { unir } from './unir.ts';

type Props<V extends string> = {
  etiqueta: string;
  valor: V;
  opciones: ReadonlyArray<{ valor: V; texto: string }>;
  alCambiar: (valor: V) => void;
  /** Que bajen de línea también en el celular: para cuando ninguna opción puede quedar escondida. */
  envolver?: boolean;
};

/** Un filtro a la vista: todas las opciones como botones y la elegida marcada. Un toque, sin abrir listas. */
export function ChipsDeFiltro<V extends string>({ etiqueta, valor, opciones, alCambiar, envolver }: Props<V>) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span id={id} className="text-sm font-medium text-texto-suave">{etiqueta}</span>
      <div role="group" aria-labelledby={id} className={unir('-mx-1 flex gap-2 px-1 py-1', envolver ? 'flex-wrap' : 'overflow-x-auto sm:flex-wrap sm:overflow-visible')}>
        {opciones.map((o) => (
          <button
            key={o.valor}
            type="button"
            aria-pressed={o.valor === valor}
            onClick={() => alCambiar(o.valor)}
            className={unir(
              'inline-flex min-h-(--alto-control) shrink-0 cursor-pointer items-center rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-colors duration-150',
              o.valor === valor ? 'border-accion bg-accion text-accion-texto' : 'border-borde bg-superficie text-texto hover:border-borde-fuerte hover:bg-superficie-alta',
            )}
          >
            {o.texto}
          </button>
        ))}
      </div>
    </div>
  );
}
