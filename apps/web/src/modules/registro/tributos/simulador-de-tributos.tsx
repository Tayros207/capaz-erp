import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { formatearSoles, type Centimos, type EscenarioDto, type PartidaDeSimulacion, type TributosSimuladosDto } from '@capaz/shared';
import { datosOError } from '../../../shared/api/consultas.ts';
import { llamar } from '../../../shared/api/herramientas.ts';
import { CampoMonto } from '../../../shared/ui/campo-monto.tsx';
import { ChipsDeFiltro } from '../../../shared/ui/chips-de-filtro.tsx';
import { Insignia } from '../../../shared/ui/insignia.tsx';
import { useRetardo } from '../../../shared/ui/use-retardo.ts';
import { CLAVE_REGISTRO } from '../claves.ts';
import { partidasPosibles, resultadoDeSimular } from './logica-de-analisis.ts';

type FormaDeComprar = 'factura' | 'boleta';
const FORMAS: ReadonlyArray<{ valor: FormaDeComprar; texto: string }> = [{ valor: 'factura', texto: 'Con factura' }, { valor: 'boleta', texto: 'Con boleta' }];

/** Lo que se pagaría y cuánto cambia. */
export function ResultadoDeSimular({ r, con }: { r: TributosSimuladosDto; con: FormaDeComprar }) {
  const x = resultadoDeSimular(r, con);
  if (!x) return <p className="text-sm text-texto">{r.motivo}</p>;
  const cambio = x.cambioCentimos === 0 ? 'Lo mismo que antes.' : `${formatearSoles(Math.abs(x.cambioCentimos))} ${x.cambioCentimos > 0 ? 'más' : 'menos'} que antes (${formatearSoles(r.antes!.totalAPagarCentimos)}).`;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm text-texto-suave">Pagarías</p>
      <p className="font-titulo text-3xl font-semibold tracking-tight break-words text-texto">{formatearSoles(x.totalCentimos)}</p>
      <p className="text-sm text-texto">{cambio}</p>
      <p className="text-sm text-texto-suave">IGV {formatearSoles(x.igvCentimos)} · Renta {formatearSoles(x.rentaCentimos)}{x.aFavorCentimos > 0 ? ` · Queda a favor ${formatearSoles(x.aFavorCentimos)}` : ''}</p>
      {x.boletaCuestaCentimos > 0 ? <p className="text-sm font-medium text-texto">{con === 'factura' ? `Con boleta pagarías ${formatearSoles(x.boletaCuestaCentimos)} más.` : `Con factura pagarías ${formatearSoles(x.boletaCuestaCentimos)} menos.`}</p> : null}
      <ul className="m-0 mt-1 flex list-disc flex-col gap-0.5 pl-4 text-sm text-texto-suave">{r.avisos.map((t) => <li key={t}>{t}</li>)}</ul>
    </div>
  );
}

type Props = { mes: string; saldoAFavorCentimos: number; escenarios: readonly EscenarioDto[]; principal: EscenarioDto['clave'] | null };

/** «Si vendo X más y compro Y, pago Z». La cuenta la hace el servidor y no guarda nada. */
export function SimuladorDeTributos({ mes, saldoAFavorCentimos, escenarios, principal }: Props) {
  const [venta, setVenta] = useState<Centimos | null>(null);
  const [compra, setCompra] = useState<Centimos | null>(null);
  const [con, setCon] = useState<FormaDeComprar>('factura');
  const [elegida, setElegida] = useState<PartidaDeSimulacion | null>(null);
  const opciones = partidasPosibles(escenarios);
  const partida = opciones.find((o) => o.valor === elegida)?.valor ?? principal ?? 'cero';
  const montos = useRetardo(`${venta ?? 0}|${compra ?? 0}`);
  const [ventaCentimos, compraCentimos] = montos.split('|').map(Number) as [number, number];
  const hayMontos = ventaCentimos + compraCentimos > 0;
  const q = useQuery({
    queryKey: [...CLAVE_REGISTRO, 'tributos', 'simular', mes, saldoAFavorCentimos, partida, ventaCentimos, compraCentimos],
    queryFn: async () => datosOError(await llamar('tributos_simular', { mes, saldoAFavorCentimos, partida, ventaCentimos, compraCentimos })),
    enabled: hayMontos,
    placeholderData: keepPreviousData,
  });
  return (
    <section aria-labelledby="tributos-simulador" className="flex flex-col gap-4 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2"><h2 id="tributos-simulador" className="font-titulo text-lg font-semibold text-texto">¿Y si vendo o compro más?</h2><Insignia tono="info">Proyección</Insignia></div>
        <p className="text-sm text-texto-suave">Prueba montos y mira cuánto cambiaría lo que pagas. No se guarda nada.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          {opciones.length > 1 ? <ChipsDeFiltro etiqueta="Partir de" valor={partida} opciones={opciones} alCambiar={setElegida} envolver /> : null}
          <CampoMonto etiqueta="Si vendo (con IGV)" valor={venta} alCambiar={setVenta} />
          <CampoMonto etiqueta="Y compro (con IGV)" valor={compra} alCambiar={setCompra} />
          <ChipsDeFiltro etiqueta="La compra es" valor={con} opciones={FORMAS} alCambiar={setCon} envolver />
        </div>
        <div aria-live="polite" aria-busy={q.isFetching || undefined} className="min-w-0 rounded-control border border-dashed border-borde-fuerte p-4">
          {!hayMontos ? <p className="text-sm text-texto-suave">Escribe un monto de venta, de compra o los dos.</p>
            : q.isError ? <p role="alert" className="text-sm text-peligro">No pudimos calcular: {q.error.message}</p>
              : q.data ? <ResultadoDeSimular r={q.data} con={con} /> : <p className="text-sm text-texto-suave">Calculando…</p>}
        </div>
      </div>
    </section>
  );
}
