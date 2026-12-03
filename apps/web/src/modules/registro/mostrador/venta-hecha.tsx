import { CircleCheck, Printer } from 'lucide-react';
import { Link } from 'react-router';
import { formatearCantidad, milesimasATexto } from '../../../shared/formato/milesimas.ts';
import { formatearSoles } from '../../../shared/formato/soles.ts';
import { BotonDeImagen } from '../../../shared/impresion/boton-de-imagen.tsx';
import { HojaImprimible } from '../../../shared/impresion/hoja-imprimible.tsx';
import { imprimirDocumento } from '../../../shared/impresion/imprimir.ts';
import { useDatosDeEmpresaParaImprimir } from '../../../shared/impresion/usar-datos-de-empresa.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { ETIQUETA_DE_MEDIO, formatearDia } from '../logica.ts';
import { vueltoDe } from './logica.ts';
import type { Venta } from './registrar-venta.ts';

const plazoEnPalabras = (venceEn: string | null) => (venceEn ? `Paga hasta el ${formatearDia(venceEn)}` : 'Sin fecha de pago');

/** Cómo quedó pagado: al momento, con su vuelto; o fiado, con lo que debe. */
function PagoDelTicket({ venta }: { venta: Venta }) {
  const medio = ETIQUETA_DE_MEDIO[venta.medio].toLowerCase();
  if (venta.fiado) {
    return (
      <>
        {venta.fiado.aCuentaCentimos > 0 ? <p>A cuenta {formatearSoles(venta.fiado.aCuentaCentimos)} con {medio}</p> : null}
        <p className="font-bold">Queda debiendo {formatearSoles(venta.fiado.debeCentimos)}. {plazoEnPalabras(venta.fiado.venceEn)}.</p>
      </>
    );
  }
  const vuelto = venta.recibidoCentimos === null ? '' : ` · recibido ${formatearSoles(venta.recibidoCentimos)}, vuelto ${formatearSoles(vueltoDe(venta.totalCentimos, venta.recibidoCentimos))}`;
  return <p>Pagó con {medio}{vuelto}</p>;
}

/** El ticket que se entrega: es un comprobante interno, no una boleta. */
function Ticket({ venta }: { venta: Venta }) {
  const empresa = useDatosDeEmpresaParaImprimir().datos;
  return (
    <HojaImprimible titulo={`Ticket ${venta.codigo}`} empresa={empresa} formato="a6" para={venta.cliente}>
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
      <PagoDelTicket venta={venta} />
    </HojaImprimible>
  );
}

function Resumen({ venta }: { venta: Venta }) {
  const vuelto = venta.recibidoCentimos === null ? 0 : vueltoDe(venta.totalCentimos, venta.recibidoCentimos);
  return (
    <div role="status" className="flex flex-col items-center gap-2 text-center print:hidden">
      <CircleCheck aria-hidden className="size-14 text-exito" />
      <h2 className="font-titulo text-2xl font-semibold text-texto">
        {venta.fiado ? `Fiado anotado: queda debiendo ${formatearSoles(venta.fiado.debeCentimos)}` : `Venta anotada: ${formatearSoles(venta.totalCentimos)}`}
      </h2>
      {venta.fiado ? <p className="text-texto-suave">{venta.cliente} · {plazoEnPalabras(venta.fiado.venceEn)}</p> : null}
      {vuelto > 0 ? <p className="font-titulo text-3xl font-semibold text-exito tabular-nums">Entrega {formatearSoles(vuelto)} de vuelto</p> : null}
    </div>
  );
}

export function VentaHecha({ venta, alNueva }: { venta: Venta; alNueva: () => void }) {
  return (
    <div className="flex flex-col items-center gap-4">
      <Resumen venta={venta} />
      <div className="flex flex-wrap items-center justify-center gap-2 print:hidden">
        <Boton variante="primario" tamano="grande" onClick={alNueva}>Nueva venta</Boton>
        <Boton tamano="grande" onClick={() => void imprimirDocumento()}><Printer aria-hidden className="size-4" />Imprimir ticket</Boton>
        <BotonDeImagen etiqueta="Ticket como imagen" />
        {venta.fiado ? <Link to={`/m/registro/deudas/${venta.fiado.deudaId}`} className="inline-flex min-h-11 items-center px-3 font-medium text-accion hover:underline">Ver la deuda</Link> : null}
      </div>
      <div className="max-w-full overflow-x-auto"><Ticket venta={venta} /></div>
    </div>
  );
}
