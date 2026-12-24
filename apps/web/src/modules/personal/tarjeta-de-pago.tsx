import { formatearSoles, type FilaDePagoDto } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { aPagarDeFila, cuentaCorta, faltaElMonto, insigniaDeFila, textoDeFechaDePago, textoDePeriodo, TONO_DE_SITUACION } from './logica-pagos.ts';

const CAJA = 'flex w-full flex-col gap-2 rounded-tarjeta border bg-superficie p-4 text-left shadow-tarjeta';

function Contenido({ fila }: { fila: FilaDePagoDto }) {
  const aPagar = aPagarDeFila(fila);
  const cuenta = cuentaCorta(fila);
  const fechaDePago = textoDeFechaDePago(fila);
  return (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium text-texto">{fila.colaboradorNombre}</span>
          <span className="text-sm text-texto-suave">{fila.periodo ? `Del ${textoDePeriodo(fila.periodo)}` : (fila.cargo ?? 'Sin cargo')}</span>
          {fechaDePago ? <span className="text-sm font-medium text-texto">{fechaDePago}</span> : null}
        </span>
        <Insignia tono={TONO_DE_SITUACION[fila.situacion]}>{insigniaDeFila(fila)}</Insignia>
      </span>
      {faltaElMonto(fila) ? (
        <span className="text-sm font-medium text-aviso">Período incompleto: escribe cuánto le toca</span>
      ) : aPagar === null ? (
        <span className="font-medium text-accion">Decir cuánto gana</span>
      ) : (
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="font-titulo text-2xl font-semibold tabular-nums text-texto">{formatearSoles(aPagar)}</span>
          {cuenta ? <span className="text-sm tabular-nums text-texto-suave">{cuenta}</span> : null}
        </span>
      )}
    </>
  );
}

/** Al pagar a varios: `elegible` si se puede pagar de un toque; las demás quedan a la vista, apagadas. */
export type SeleccionDeTarjeta = { elegible: boolean; elegida: boolean; alAlternar: () => void };

/** Una persona: a quién, de qué período y cuánto. Toda la tarjeta es el botón (o la casilla, al pagar a varios). */
export function TarjetaDePago({ fila, alAbrir, seleccion }: { fila: FilaDePagoDto; alAbrir: () => void; seleccion?: SeleccionDeTarjeta | null }) {
  if (!seleccion) {
    return (
      <li>
        <button type="button" onClick={alAbrir} className={`${CAJA} cursor-pointer border-borde transition-colors hover:border-borde-fuerte focus-visible:outline-2 focus-visible:outline-accion`}>
          <Contenido fila={fila} />
        </button>
      </li>
    );
  }
  if (!seleccion.elegible) {
    return (
      <li className={`${CAJA} border-dashed border-borde opacity-70`}>
        <Contenido fila={fila} />
      </li>
    );
  }
  return (
    <li>
      <label className={`${CAJA} cursor-pointer transition-colors ${seleccion.elegida ? 'border-accion ring-1 ring-accion' : 'border-borde hover:border-borde-fuerte'}`}>
        <span className="flex items-center gap-2 text-sm font-medium text-texto">
          <input type="checkbox" className="size-5 shrink-0 cursor-pointer accent-accion" checked={seleccion.elegida} onChange={seleccion.alAlternar} />
          {seleccion.elegida ? 'Se paga ahora' : 'Pagar también'}
        </span>
        <Contenido fila={fila} />
      </label>
    </li>
  );
}

export function AvisoDeAnteriores({ cantidad, alRevisar }: { cantidad: number; alRevisar: () => void }) {
  return (
    <div role="status" className="flex flex-col gap-3 rounded-tarjeta border border-aviso/35 bg-aviso/10 p-4 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-texto">
        <strong>Antes de descontar adelantos:</strong> hay {cantidad} {cantidad === 1 ? 'adelanto registrado' : 'adelantos registrados'} antes de pagar desde aquí. Dinos cuáles se deben todavía; mientras tanto no se le descuentan a nadie.
      </p>
      <Boton variante="primario" className="shrink-0" onClick={alRevisar}>Revisar adelantos</Boton>
    </div>
  );
}
