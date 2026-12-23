import { formatearSoles, type BoletasDeCompraResumenDto, type TributosAcumuladosDto } from '@capaz/shared';
import { Insignia } from '../../../shared/ui/insignia.tsx';
import { unir } from '../../../shared/ui/unir.ts';
import { nombreDelMes } from '../logica-cobertura.ts';
import { tonoDelTope, topeDeBoletas, topesDelAnio, type FilaDeTope } from './logica-de-tributos.ts';

const COLOR = { neutro: 'bg-accion', aviso: 'bg-aviso', peligro: 'bg-peligro' } as const;

function Tope({ f, esMinimo }: { f: FilaDeTope; esMinimo: boolean }) {
  const tono = tonoDelTope(f.porcentaje);
  return (
    <li className="flex flex-col gap-1.5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="min-w-0 font-medium break-words text-texto">{f.titulo}</span>
        <Insignia tono={tono}>{esMinimo ? 'Al menos ' : ''}{f.porcentaje} %</Insignia>
      </div>
      {/* La barra repite el porcentaje escrito arriba: para un lector de pantalla sobra. */}
      <div aria-hidden className="h-2 overflow-hidden rounded-full bg-superficie-alta">
        <div className={unir('h-full rounded-full', COLOR[tono as keyof typeof COLOR])} style={{ width: `${Math.min(100, f.porcentaje)}%` }} />
      </div>
      <p className="text-sm text-texto-suave"><span className="tabular-nums">{formatearSoles(f.usadoCentimos)} de {formatearSoles(f.topeCentimos)}.</span> {f.nota}</p>
    </li>
  );
}

/** El año contra los topes del régimen. Con meses sin ventas anotadas se dice que lo sumado es un mínimo. */
export function FichaDelAnio({ a, boletas }: { a: TributosAcumuladosDto; boletas: BoletasDeCompraResumenDto | null }) {
  const deBoletas = boletas ? topeDeBoletas(boletas) : null;
  const topes = topesDelAnio(a);
  return (
    <section aria-labelledby="tributos-del-anio" className="flex flex-col gap-2 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="tributos-del-anio" className="font-titulo font-semibold text-texto">Lo que llevas del {a.anio}</h2>
        <Insignia tono="aviso">Estimado</Insignia>
      </div>
      {topes.length + (deBoletas ? 1 : 0) === 0 ? <p className="text-sm text-texto-suave">Tu régimen no tiene topes de ventas ni de compras.</p> : (
        <ul className="m-0 grid list-none gap-x-6 divide-y divide-borde p-0">
          {topes.map((f) => <Tope key={f.clave} f={f} esMinimo={a.esMinimo} />)}
          {deBoletas ? <Tope key="boletas" f={deBoletas} esMinimo={false} /> : null}
        </ul>
      )}
      {a.mesesSinVentas.length > 0 ? <p className="text-sm text-texto-suave">Sin ventas anotadas: {a.mesesSinVentas.map(nombreDelMes).join(', ')}.</p> : null}
      {a.avisos.length > 0 ? <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-sm text-texto">{a.avisos.map((t) => <li key={t} className="break-words">{t}</li>)}</ul> : null}
    </section>
  );
}
