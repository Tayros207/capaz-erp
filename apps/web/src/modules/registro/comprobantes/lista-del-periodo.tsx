import { useState } from 'react';
import type { ComprobanteDto, FacturaDto } from '@capaz/shared';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { comprobanteDe, type FilaDeRegistro } from '../contador/declaracion/registros.ts';
import { FilaDeLaLista, type PropsDeFila } from './fila-de-la-lista.tsx';
import { coincide } from './logica.ts';

// Lo que entra al registro del mes, del último al primero. Es la misma lista de la que sale el resumen: lo que sumas es lo que ves.
// Los comprobantes se pueden anular; las facturas que vienen del módulo Compras son de solo lectura y se ven allá.

const MAXIMO = 15;
/** Con pocas filas se ven todas de un vistazo: el buscador solo estorba. */
const MINIMO_PARA_BUSCAR = 6;

type Props = Pick<PropsDeFila, 'mes' | 'puedeAnular' | 'puedeAnotar' | 'veCompras' | 'alAnular' | 'alCorregir' | 'alAnotarFactura'> & {
  /** El registro del mes (compras o ventas), tal como lo calcula la declaración. */
  registro: readonly FilaDeRegistro[];
  comprobantes: ReadonlyMap<string, ComprobanteDto>;
  facturas: ReadonlyMap<string, FacturaDto>;
  /** Las filas que parecen la misma factura anotada dos veces (solo compras). */
  repetidas: ReadonlySet<string>;
};

export function ListaDelPeriodo({ registro, comprobantes, facturas, repetidas, ...resto }: Props) {
  const [todas, setTodas] = useState(false);
  const [buscado, setBuscado] = useState('');
  const vivas = registro.filter((f) => !f.anulado).reverse();
  const sonCompras = [...comprobantes.values()].some((c) => c.sentido === 'compra');
  if (vivas.length === 0) return <p className="rounded-tarjeta border border-borde p-4 text-center text-sm text-texto-suave">Todavía no hay nada anotado en este mes.</p>;
  const halladas = vivas.filter((f) => coincide(buscado, [f.contacto, comprobanteDe(f), (f.totalCentimos / 100).toFixed(2)]));
  return (
    <section aria-label="En el registro del mes" className="flex flex-col gap-2">
      <h3 className="text-base font-semibold text-texto">Lo registrado este mes</h3>
      <p className="text-sm text-texto-suave">Toca una fila para ver su detalle, editarla o eliminarla{sonCompras ? ', y para dar entrada al almacén o anotar su pago' : ''}.</p>
      {vivas.length >= MINIMO_PARA_BUSCAR ? <Campo etiqueta="Buscar" type="search" value={buscado} placeholder="Nombre, serie y número o importe" onChange={(e) => setBuscado(e.target.value)} /> : null}
      {halladas.length === 0 ? <p role="status" className="text-sm text-texto-suave">Nada coincide con «{buscado}».</p> : (
        <ul className="m-0 flex list-none flex-col divide-y divide-borde overflow-hidden rounded-tarjeta border border-borde bg-superficie p-0">
          {halladas.slice(0, todas ? halladas.length : MAXIMO).map((f) => <FilaDeLaLista key={`${f.fuente}-${f.id}`} f={f} comprobante={comprobantes.get(f.id)} factura={facturas.get(f.id)} repetida={repetidas.has(f.id)} {...resto} />)}
        </ul>
      )}
      {halladas.length > MAXIMO ? <div><Boton variante="fantasma" aria-expanded={todas} onClick={() => setTodas(!todas)}>{todas ? 'Ver menos' : `Ver los ${halladas.length - MAXIMO} más`}</Boton></div> : null}
    </section>
  );
}
