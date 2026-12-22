import { useState } from 'react';
import type { ComprobanteDto, FacturaDto } from '@capaz/shared';
import { Boton } from '../../../shared/ui/boton.tsx';
import type { FilaDeRegistro } from '../contador/declaracion/registros.ts';
import { FilaDeLaLista, type PropsDeFila } from './fila-de-la-lista.tsx';

// Lo que entra al registro del mes, del último al primero. Es la misma lista de la que sale el resumen: lo que sumas es lo que ves.
// Los comprobantes se pueden anular; las facturas que vienen del módulo Compras son de solo lectura y se ven allá.

const MAXIMO = 15;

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
  const vivas = registro.filter((f) => !f.anulado).reverse();
  if (vivas.length === 0) return null;
  return (
    <section aria-label="En el registro del mes" className="flex flex-col gap-1">
      <h3 className="text-sm font-semibold text-texto">En el registro del mes</h3>
      <ul className="m-0 flex list-none flex-col divide-y divide-borde p-0">
        {vivas.slice(0, todas ? vivas.length : MAXIMO).map((f) => <FilaDeLaLista key={`${f.fuente}-${f.id}`} f={f} comprobante={comprobantes.get(f.id)} factura={facturas.get(f.id)} repetida={repetidas.has(f.id)} {...resto} />)}
      </ul>
      {vivas.length > MAXIMO ? <div><Boton variante="fantasma" aria-expanded={todas} onClick={() => setTodas(!todas)}>{todas ? 'Ver menos' : `Ver los ${vivas.length - MAXIMO} más`}</Boton></div> : null}
    </section>
  );
}
