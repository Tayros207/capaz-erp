import { CircleCheck, Printer } from 'lucide-react';
import { formatearCantidad, milesimasATexto } from '../../../shared/formato/milesimas.ts';
import { formatearSoles } from '../../../shared/formato/soles.ts';
import { HojaImprimible } from '../../../shared/impresion/hoja-imprimible.tsx';
import { imprimirDocumento } from '../../../shared/impresion/imprimir.ts';
import { useDatosDeEmpresaParaImprimir } from '../../../shared/impresion/usar-datos-de-empresa.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { ETIQUETA_DE_MEDIO, formatearDia } from '../logica.ts';
import type { Venta } from './cobro.tsx';
import { vueltoDe } from './logica.ts';

/** El ticket que se entrega: es un comprobante interno, no una boleta. */
function Ticket({ venta }: { venta: Venta }) {
  const empresa = useDatosDeEmpresaParaImprimir().datos;
  return (
    <HojaImprimible titulo={`Ticket ${venta.codigo}`} empresa={empresa} formato="a6">
      <p>{formatearDia(venta.fecha)}{venta.cliente ? ` · ${venta.cliente}` : ''}</p>
      <table>
        <thead><tr><th className="text-left">Detalle</th><th className="text-right">Importe</th></tr></thead>
        <tbody>
          {venta.lineas.map((l, i) => (
            <tr key={i}>
              <td>{l.descripcion}<br />{formatearCantidad(l.cantidadMilesimas)} × S/ {milesimasATexto(l.precioUnitarioMilesimas)}</td>
              <td className="text-right">{formatearSoles(l.subtotalCentimos)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-right text-[13pt] font-bold">Total {formatearSoles(venta.totalCentimos)}</p>
      <p>Pagó con {ETIQUETA_DE_MEDIO[venta.medio].toLowerCase()}{venta.recibidoCentimos !== null ? ` · recibido ${formatearSoles(venta.recibidoCentimos)}, vuelto ${formatearSoles(vueltoDe(venta.totalCentimos, venta.recibidoCentimos))}` : ''}</p>
    </HojaImprimible>
  );
}

export function VentaHecha({ venta, alNueva }: { venta: Venta; alNueva: () => void }) {
  const vuelto = venta.recibidoCentimos === null ? 0 : vueltoDe(venta.totalCentimos, venta.recibidoCentimos);
  return (
    <div className="flex flex-col items-center gap-4">
      <div role="status" className="flex flex-col items-center gap-2 text-center print:hidden">
        <CircleCheck aria-hidden className="size-14 text-exito" />
        <h2 className="font-titulo text-2xl font-semibold text-texto">Venta anotada: {formatearSoles(venta.totalCentimos)}</h2>
        {vuelto > 0 ? <p className="font-titulo text-3xl font-semibold text-exito tabular-nums">Entrega {formatearSoles(vuelto)} de vuelto</p> : null}
      </div>
      <div className="flex flex-wrap justify-center gap-2 print:hidden">
        <Boton variante="primario" tamano="grande" onClick={alNueva}>Nueva venta</Boton>
        <Boton tamano="grande" onClick={() => void imprimirDocumento()}><Printer aria-hidden className="size-4" />Imprimir ticket</Boton>
      </div>
      <div className="max-w-full overflow-x-auto"><Ticket venta={venta} /></div>
    </div>
  );
}
