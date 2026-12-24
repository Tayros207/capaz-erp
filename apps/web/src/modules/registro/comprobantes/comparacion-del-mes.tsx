import { formatearSoles } from '@capaz/shared';
import type { Extras } from '../contador/extras.ts';
import { registroDeComprasDe, registroDeVentas } from '../contador/declaracion/registros.ts';
import { rangoDelMes } from '../contador/logica.ts';
import { compararMes, type Cruce } from './comparacion.ts';
import type { EstadoDeFacturas } from './logica.ts';

// El panel del costado: compras menos ventas del mes. Se recalcula solo al anotar, corregir o anular.

const lectura = (diferencia: number): string =>
  diferencia === 0 ? 'Compras y ventas van iguales.' : diferencia > 0 ? `Compraste ${formatearSoles(diferencia)} más de lo que vendiste.` : `Vendiste ${formatearSoles(-diferencia)} más de lo que compraste.`;

function Cifras({ compras, ventas }: Pick<Cruce, 'compras' | 'ventas'>) {
  return (
    <dl className="m-0 flex flex-col gap-0.5 text-sm">
      {([['Compras', compras], ['Ventas', ventas]] as const).map(([etiqueta, valor]) => (
        <div key={etiqueta} className="flex justify-between gap-3">
          <dt className="text-texto-suave">{etiqueta}</dt>
          <dd className="m-0 whitespace-nowrap text-texto tabular-nums">{formatearSoles(valor)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function ComparacionDelMes({ mes, extras, facturas }: { mes: string; extras: Extras; facturas: EstadoDeFacturas }) {
  const rango = rangoDelMes(mes);
  const comprobantes = extras.comprobantes ?? [];
  const compras = registroDeComprasDe({ comprobantes, facturas: extras.facturas, documentos: extras.documentos }, rango);
  const { general, porTipo, sinSumar } = compararMes(compras, registroDeVentas(comprobantes, rango));
  return (
    <aside aria-label="Compras menos ventas del mes" className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 rounded-tarjeta border-2 border-accion bg-superficie p-4 shadow-tarjeta">
        <h2 className="text-sm font-medium text-texto-suave">Compras − ventas del mes</h2>
        <p className="font-titulo text-3xl font-semibold tracking-tight text-texto tabular-nums">{formatearSoles(general.diferencia)}</p>
        <p className="text-sm text-texto">{lectura(general.diferencia)}</p>
        <div className="border-t border-borde pt-2"><Cifras compras={general.compras} ventas={general.ventas} /></div>
      </div>
      <h3 className="text-sm font-medium text-texto-suave">Entre iguales</h3>
      <ul className="m-0 flex list-none flex-col divide-y divide-borde rounded-tarjeta border border-borde bg-superficie p-0">
        {porTipo.map((c) => (
          <li key={c.tipo} className="flex flex-col gap-1 px-4 py-3">
            <p className="flex justify-between gap-3 text-sm font-medium text-texto">
              <span>{c.nombre}</span>
              <span className="whitespace-nowrap tabular-nums">{formatearSoles(c.diferencia)}</span>
            </p>
            <Cifras compras={c.compras} ventas={c.ventas} />
          </li>
        ))}
      </ul>
      {facturas === 'sin_acceso' || facturas === 'error' ? <p role="status" className="text-sm text-aviso">Las compras no incluyen las facturas del módulo Compras.</p> : null}
      {sinSumar > 0 ? <p role="status" className="text-sm text-texto-suave">Lo anotado en otra moneda sin tipo de cambio no suma.</p> : null}
    </aside>
  );
}
