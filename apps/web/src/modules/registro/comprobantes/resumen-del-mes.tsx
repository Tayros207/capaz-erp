import { formatearSoles } from '@capaz/shared';
import type { FilaDeRegistro } from '../contador/declaracion/registros.ts';
import { totalesDelRegistro, type SentidoDeFila } from './filas.ts';

// Lo que suma el mes, a la vista: para compararlo de un golpe con la hoja de cálculo.

export function ResumenDelMes({ registro, sentido }: { registro: readonly FilaDeRegistro[]; sentido: SentidoDeFila }) {
  const t = totalesDelRegistro(registro);
  const unidades = sentido === 'compra' ? 'compras' : 'ventas';
  const notas = [
    t.deCompras > 0 ? `${t.deCompras === 1 ? '1 viene' : `${t.deCompras} vienen`} de Compras.` : '',
    t.sinSumar > 0 ? `${t.sinSumar === 1 ? '1 en otra moneda no suma' : `${t.sinSumar} en otra moneda no suman`}: anótala con su tipo de cambio.` : '',
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-1">
      <div role="group" aria-label={`Resumen de ${unidades} del mes`} className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
        <div>
          <p className="text-sm text-texto-suave">Total de {unidades} del mes</p>
          <p className="font-titulo text-3xl font-semibold tracking-tight text-texto tabular-nums">{formatearSoles(t.total)}</p>
        </div>
        <dl className="m-0 grid w-full grid-cols-3 gap-4 text-sm sm:w-auto sm:gap-8">
          {([['Comprobantes', String(t.cantidad)], ['Base', formatearSoles(t.base)], ['IGV', formatearSoles(t.igv)]] as const).map(([etiqueta, valor]) => (
            <div key={etiqueta}>
              <dt className="text-texto-suave">{etiqueta}</dt>
              <dd className="m-0 font-semibold whitespace-nowrap text-texto tabular-nums">{valor}</dd>
            </div>
          ))}
        </dl>
      </div>
      {notas.length > 0 ? <p role="status" className="text-sm text-texto-suave">{notas.join(' ')}</p> : null}
    </div>
  );
}
