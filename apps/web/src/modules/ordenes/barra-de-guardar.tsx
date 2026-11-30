import { formatearSoles } from '../../shared/formato/soles.ts';
import { Boton } from '../../shared/ui/boton.tsx';

type Props = {
  totalCentimos: number;
  falta: readonly string[];
  aviso?: string;
  enviando: boolean;
  textoDeConfirmar: string;
  alCancelar: () => void;
  alGuardar: () => void;
  alConfirmar: () => void;
};

/**
 * La barra que acompaña al pedido nuevo: el total, qué falta y los botones, siempre a la vista. En móvil queda sobre la
 * barra de navegación; a la derecha deja libre el sitio del botón flotante del asistente.
 */
export function BarraDeGuardar({ totalCentimos, falta, aviso, enviando, textoDeConfirmar, alCancelar, alGuardar, alConfirmar }: Props) {
  return (
    <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex flex-col gap-2 border-t border-borde bg-superficie/95 pr-20 pl-4 py-3 shadow-elevada backdrop-blur md:bottom-0 md:-mx-6 md:pr-24 md:pl-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col">
          <span className="font-titulo text-2xl font-semibold whitespace-nowrap text-texto tabular-nums">Total {formatearSoles(totalCentimos)}</span>
          <span role="status" className={falta.length > 0 ? 'text-sm text-aviso' : 'text-sm font-medium text-exito'}>
            {falta.length > 0 ? `Falta ${falta.join(', ')}.` : 'Listo para confirmar.'}
          </span>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {/* En el celular se sale con la ruta de arriba: así los dos botones que importan caben en una línea. */}
          <span className="hidden sm:contents"><Boton variante="fantasma" disabled={enviando} onClick={alCancelar}>Cancelar</Boton></span>
          <Boton disabled={enviando} onClick={alGuardar} aria-label="Guardar borrador" title="Lo guardas para terminarlo después; todavía no tiene número"><span>Guardar<span className="hidden sm:inline"> borrador</span></span></Boton>
          <Boton variante="primario" tamano="grande" cargando={enviando} onClick={alConfirmar} title="El cliente ya aceptó: recibe su número">{textoDeConfirmar}</Boton>
        </div>
      </div>
      {aviso ? <p role="alert" className="text-sm font-medium text-peligro">{aviso}</p> : null}
    </div>
  );
}
