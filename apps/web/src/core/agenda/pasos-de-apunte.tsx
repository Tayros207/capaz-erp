import { Trash2 } from 'lucide-react';
import type { PasoDeApunte } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { CLASES_DE_CONTROL } from '../../shared/ui/campo-comun.ts';
import { CasillaDeSeleccion } from '../../shared/ui/datos/casilla-de-seleccion.tsx';
import { MAXIMO_DE_PASOS_DE_APUNTE, MAXIMO_DE_PASO_DE_APUNTE, agregarPaso, cambiarPaso, quitarPaso, resumenDePasos } from './logica-apunte.ts';

type Props = { pasos: PasoDeApunte[]; error?: string | undefined; alCambiar: (pasos: PasoDeApunte[]) => void };

/** La lista de pasos de un apunte: cada uno con su casilla, su texto y un botón para quitarlo. */
export function PasosDeApunte({ pasos, error, alCambiar }: Props) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2 border-0 p-0">
      <legend className="mb-1 flex w-full flex-wrap items-baseline justify-between gap-2 p-0 text-sm font-medium text-texto">
        <span>Pasos</span><span className="font-normal text-texto-suave">{resumenDePasos(pasos)}</span>
      </legend>
      <ul className="flex list-none flex-col gap-1 p-0">
        {pasos.map((p, i) => (
          <li key={i} className="flex items-center gap-1">
            <CasillaDeSeleccion etiqueta={`Paso ${i + 1} hecho`} marcada={p.hecho} onCambio={() => alCambiar(cambiarPaso(pasos, i, { hecho: !p.hecho }))} />
            <input
              type="text" aria-label={`Paso ${i + 1}`} value={p.texto} maxLength={MAXIMO_DE_PASO_DE_APUNTE} onChange={(e) => alCambiar(cambiarPaso(pasos, i, { texto: e.target.value }))}
              className={`${CLASES_DE_CONTROL} border-borde-fuerte ${p.hecho ? 'text-texto-suave line-through' : ''}`}
            />
            <Boton variante="fantasma" aria-label={`Quitar el paso ${i + 1}`} onClick={() => alCambiar(quitarPaso(pasos, i))}><Trash2 aria-hidden className="size-4" /></Boton>
          </li>
        ))}
      </ul>
      {error ? <p className="text-sm font-medium text-peligro">{error}</p> : null}
      <div><Boton icono="mas" disabled={pasos.length >= MAXIMO_DE_PASOS_DE_APUNTE} onClick={() => alCambiar(agregarPaso(pasos))}>Agregar paso</Boton></div>
    </fieldset>
  );
}
