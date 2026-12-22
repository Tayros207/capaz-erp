import { Link } from 'react-router';
import type { VariosPagadosDto } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { HojaInferior } from '../../shared/ui/hoja-inferior.tsx';
import { Icono } from '../../shared/ui/icono.tsx';
import { resultadoDeVarios, textoDePagarAVarios } from './logica-pagos-control.ts';
import type { PagarAVarios } from './use-pagar-a-varios.ts';

// Lo que se ve al pagar a varios de un toque: la barra fija con el total y la hoja del resultado.
// El estado (quiénes están elegidos, el envío) vive en `use-pagar-a-varios.ts`.

/** La barra que queda fija abajo mientras se elige: cuántos, cuánto y el botón de pagar. */
export function BarraDeVarios({ varios }: { varios: PagarAVarios }) {
  return (
    <div
      role="region"
      aria-label="Pagar a varios"
      className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex flex-col gap-2 border-t border-borde bg-superficie/95 py-3 pr-20 pl-4 shadow-elevada backdrop-blur md:bottom-0 md:-mx-6 md:flex-row md:items-center md:justify-between md:pr-24 md:pl-6"
    >
      <p className="text-xs text-texto-suave md:text-sm">A cada persona se le paga lo que ves en su tarjeta, por su medio de siempre.</p>
      <div className="flex flex-wrap items-center gap-2 md:flex-nowrap">
        <Boton variante="fantasma" className="flex-1 md:flex-none" disabled={varios.enviando} onClick={varios.alternarTodos}>{varios.todosElegidos ? 'Quitar todos' : 'Elegir todos'}</Boton>
        <Boton className="flex-1 md:flex-none" disabled={varios.enviando} onClick={varios.cancelar}>Cancelar</Boton>
        <Boton variante="primario" tamano="grande" className="w-full md:w-auto" cargando={varios.enviando} disabled={varios.total.personas === 0} onClick={() => void varios.pagar()}>{textoDePagarAVarios(varios.total)}</Boton>
      </div>
    </div>
  );
}

/** Lo que se ve al terminar: a cuántos se pagó, cuánto y qué quedó por aprobar en Dinero. */
export function ResultadoDeVarios({ resultado, alCerrar }: { resultado: VariosPagadosDto | null; alCerrar: () => void }) {
  const texto = resultado ? resultadoDeVarios(resultado) : null;
  return (
    <HojaInferior abierto={resultado !== null} alCerrar={alCerrar} titulo="Pagos registrados">
      {texto ? (
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <span className="grid size-14 place-items-center rounded-full bg-exito/15 text-exito"><Icono nombre="exito" className="size-8" /></span>
          <p className="font-titulo text-xl font-semibold text-texto">{texto.titulo}</p>
          <p className="font-titulo text-3xl font-semibold tabular-nums text-texto">{texto.total}</p>
          <p className="text-sm text-texto-suave">{texto.detalle}</p>
          <div className="mt-2 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
            <Link to="/bandeja" className="inline-flex min-h-(--alto-control) items-center justify-center rounded-control border border-borde bg-superficie px-5 font-medium text-texto shadow-sutil hover:border-borde-fuerte hover:bg-superficie-alta">Ir a la bandeja</Link>
            <Boton variante="primario" tamano="grande" onClick={alCerrar}>Listo</Boton>
          </div>
        </div>
      ) : null}
    </HojaInferior>
  );
}
