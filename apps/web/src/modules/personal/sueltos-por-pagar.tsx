import { useState } from 'react';
import { formatearSoles, type PagoAlPersonalDto } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { resolverAccion } from './acciones.ts';
import { descartarPago } from './api-pagos.ts';

function Suelto({ pago, alPagar }: { pago: PagoAlPersonalDto; alPagar: () => void }) {
  const [descartando, setDescartando] = useState(false);
  async function descartar() {
    setDescartando(true);
    await resolverAccion(descartarPago(pago.id), 'Pago suelto descartado.');
    setDescartando(false);
  }
  return (
    <li className="flex flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <div className="flex items-start justify-between gap-2">
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium text-texto">{pago.colaboradorNombre}</span>
          <span className="break-words text-sm text-texto-suave">{pago.nota ?? 'Pago suelto'}</span>
        </span>
        <Insignia tono="info">Por pagar</Insignia>
      </div>
      <span className="font-titulo text-2xl font-semibold tabular-nums text-texto">{formatearSoles(pago.aPagarCentimos)}</span>
      <div className="flex gap-2">
        <Boton variante="primario" className="flex-1" disabled={descartando} onClick={alPagar}>Pagar</Boton>
        <Boton cargando={descartando} onClick={() => void descartar()}>Descartar</Boton>
      </div>
    </li>
  );
}

/** Los pagos sueltos guardados «para después»: se pagan o se descartan desde aquí. */
export function SueltosPorPagar({ pagos, alPagar }: { pagos: readonly PagoAlPersonalDto[]; alPagar: (p: PagoAlPersonalDto) => void }) {
  if (pagos.length === 0) return null;
  return (
    <section aria-label="Pagos sueltos por pagar" className="flex flex-col gap-2">
      <h2 className="font-titulo font-semibold text-texto">Pagos sueltos por pagar</h2>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {pagos.map((p) => <Suelto key={p.id} pago={p} alPagar={() => alPagar(p)} />)}
      </ul>
    </section>
  );
}
