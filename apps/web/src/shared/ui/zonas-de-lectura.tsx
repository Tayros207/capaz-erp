import { useRef } from 'react';
import { unir } from './unir.ts';
import { siguienteLectura } from './logica-grafico-apilado.ts';

type Props = {
  etiqueta: string;
  /** Lo que dice cada zona, ya en palabras. */
  lecturas: readonly string[];
  activo: number;
  alCambiar: (i: number) => void;
  izquierda: number;
  arriba: number;
  ancho: number;
  alto: number;
};

/**
 * Las franjas que se tocan, se señalan o se recorren con las flechas para leer un punto del gráfico: en el celular no hay cursor y
 * una barra de 8 px no se acierta con el dedo. Una sola parada de tabulación por gráfico.
 */
export function ZonasDeLectura({ etiqueta, lecturas, activo, alCambiar, izquierda, arriba, ancho, alto }: Props) {
  const caja = useRef<HTMLDivElement>(null);
  const mover = (tecla: string): boolean => {
    const i = siguienteLectura(tecla, activo, lecturas.length);
    if (i === null) return false;
    alCambiar(i);
    caja.current?.querySelectorAll('button')[i]?.focus();
    return true;
  };
  return (
    <div ref={caja} role="group" aria-label={`Leer ${etiqueta} punto por punto`} className="absolute flex" style={{ left: izquierda, top: arriba, width: ancho, height: alto }}>
      {lecturas.map((texto, i) => (
        <button
          key={texto}
          type="button"
          aria-label={texto}
          aria-pressed={i === activo}
          tabIndex={i === activo ? 0 : -1}
          onClick={() => alCambiar(i)}
          onPointerEnter={() => alCambiar(i)}
          onKeyDown={(e) => { if (mover(e.key)) e.preventDefault(); }}
          className={unir('h-full min-w-0 flex-1 cursor-pointer border-0 p-0', i === activo && lecturas.length > 1 ? 'bg-texto/5' : 'bg-transparent')}
        />
      ))}
    </div>
  );
}
