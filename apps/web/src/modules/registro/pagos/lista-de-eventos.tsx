import type { EventoDePagoDto } from '@capaz/shared';
import { formatearFechaHora } from '../../../shared/formato/fechas.ts';
import { textoDeEvento } from './logica-historial.ts';

/** Los hechos de un pago o de un lote, el más reciente primero: qué pasó, quién y cuándo, con su motivo. */
export function ListaDeEventos({ eventos, nombre, etiqueta }: { eventos: readonly EventoDePagoDto[]; nombre: (id: string) => string; etiqueta: string }) {
  if (eventos.length === 0) return <p className="text-texto-suave">Todavía no hay hechos registrados.</p>;
  return (
    <ol aria-label={etiqueta} className="flex flex-col gap-2">
      {eventos.map((e) => {
        const t = textoDeEvento(e);
        return (
          <li key={e.id} className="flex flex-col gap-0.5 rounded-control border border-borde bg-superficie px-3 py-2">
            <p className="font-medium">{t.titulo}</p>
            {t.detalle ? <p className="text-sm break-words">Motivo: {t.detalle}</p> : null}
            <p className="text-sm text-texto-suave">{nombre(e.usuarioId)} · {formatearFechaHora(e.creadoEn)}</p>
          </li>
        );
      })}
    </ol>
  );
}
