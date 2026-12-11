import { formatearSoles, NOMBRES_DE_COMPROBANTE, periodoDeComprobante, type ComprobanteDto } from '@capaz/shared';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Insignia } from '../../../shared/ui/insignia.tsx';
import type { SentidoDeFila } from './filas.ts';

// Lo anotado en el periodo, del último al primero, para revisarlo y anular lo que se anotó mal.

const MAXIMO = 15;

type Props = { sentido: SentidoDeFila; lista: readonly ComprobanteDto[]; mes: string; puedeAnular: boolean; alAnular: (c: ComprobanteDto) => void };

export function ListaDelPeriodo({ sentido, lista, mes, puedeAnular, alAnular }: Props) {
  const delPeriodo = lista.filter((c) => c.sentido === sentido && c.estado === 'vigente' && periodoDeComprobante(c) === mes);
  if (delPeriodo.length === 0) return null;
  const vistos = delPeriodo.slice(-MAXIMO).reverse();
  return (
    <section aria-label="Anotados en el periodo" className="flex flex-col gap-1">
      <h3 className="text-sm font-semibold text-texto">Últimos anotados</h3>
      <ul className="m-0 flex list-none flex-col divide-y divide-borde p-0">
        {vistos.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
            <span className="min-w-0 break-words">
              {NOMBRES_DE_COMPROBANTE[c.tipo]} {c.serie}-{c.numero}{c.contactoNombre ? ` · ${c.contactoNombre}` : ''} · <span className="whitespace-nowrap tabular-nums">{formatearSoles(c.totalCentimos)}</span>
              {c.fechaEmision.slice(0, 7) !== mes ? <> <Insignia tono="info">Emitido el {c.fechaEmision.split('-').reverse().join('/')}</Insignia></> : null}
            </span>
            {puedeAnular ? <Boton variante="fantasma" onClick={() => alAnular(c)}>Anular</Boton> : null}
          </li>
        ))}
      </ul>
      {delPeriodo.length > MAXIMO ? <p className="text-sm text-texto-suave">y {delPeriodo.length - MAXIMO} más.</p> : null}
    </section>
  );
}
