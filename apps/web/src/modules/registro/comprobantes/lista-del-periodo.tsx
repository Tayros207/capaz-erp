import { Link } from 'react-router';
import { NOMBRES_DE_COMPROBANTE, type ComprobanteDto, type FacturaDto } from '@capaz/shared';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Insignia } from '../../../shared/ui/insignia.tsx';
import { comprobanteDe, type FilaDeRegistro } from '../contador/declaracion/registros.ts';
import { enlaceDeFactura, importeEnMoneda } from './logica.ts';

// Lo que entra al registro del mes, del último al primero. Es la misma lista de la que sale el resumen: lo que sumas es lo que ves.
// Los comprobantes se pueden anular; las facturas que vienen del módulo Compras son de solo lectura y se ven allá.

const MAXIMO = 15;
const ENLACE = 'font-medium text-accion underline';

type Props = {
  /** El registro del mes (compras o ventas), tal como lo calcula la declaración. */
  registro: readonly FilaDeRegistro[];
  comprobantes: ReadonlyMap<string, ComprobanteDto>;
  facturas: ReadonlyMap<string, FacturaDto>;
  mes: string;
  puedeAnular: boolean;
  /** Si tiene acceso al módulo Compras: sin él, no se le manda a una pantalla que no puede abrir. */
  veCompras: boolean;
  alAnular: (c: ComprobanteDto) => void;
};

function Fila({ f, mes, comprobante, factura, puedeAnular, veCompras, alAnular }: { f: FilaDeRegistro; mes: string; comprobante: ComprobanteDto | undefined; factura: FacturaDto | undefined } & Pick<Props, 'puedeAnular' | 'veCompras' | 'alAnular'>) {
  const deCompras = f.fuente === 'compras';
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
      <span className="min-w-0 break-words">
        {NOMBRES_DE_COMPROBANTE[f.tipo]} {comprobanteDe(f)}{f.contacto ? ` · ${f.contacto}` : ''} · <span className="whitespace-nowrap tabular-nums">{importeEnMoneda(f.totalCentimos, f.moneda)}</span>{' '}
        {deCompras ? <Insignia tono="info">Viene de Compras</Insignia> : null}
        {!f.suma ? <> <Insignia tono="aviso">No suma: falta el tipo de cambio</Insignia></> : null}
        {!deCompras && f.fecha.slice(0, 7) !== mes ? <> <Insignia tono="info">Emitido el {f.fecha.split('-').reverse().join('/')}</Insignia></> : null}
      </span>
      <span className="inline-flex items-center gap-2">
        {deCompras && veCompras && factura ? <Link to={enlaceDeFactura(factura)} className={ENLACE}>{factura.ordenCodigo ? `Ver la orden ${factura.ordenCodigo}` : 'Ver en Compras'}</Link> : null}
        {!deCompras && puedeAnular && comprobante ? <Boton variante="fantasma" onClick={() => alAnular(comprobante)}>Anular</Boton> : null}
      </span>
    </li>
  );
}

export function ListaDelPeriodo({ registro, comprobantes, facturas, mes, puedeAnular, veCompras, alAnular }: Props) {
  const vivas = registro.filter((f) => !f.anulado).reverse();
  if (vivas.length === 0) return null;
  return (
    <section aria-label="En el registro del mes" className="flex flex-col gap-1">
      <h3 className="text-sm font-semibold text-texto">En el registro del mes</h3>
      <ul className="m-0 flex list-none flex-col divide-y divide-borde p-0">
        {vivas.slice(0, MAXIMO).map((f) => <Fila key={`${f.fuente}-${f.id}`} f={f} mes={mes} comprobante={comprobantes.get(f.id)} factura={facturas.get(f.id)} puedeAnular={puedeAnular} veCompras={veCompras} alAnular={alAnular} />)}
      </ul>
      {vivas.length > MAXIMO ? <p className="text-sm text-texto-suave">y {vivas.length - MAXIMO} más.</p> : null}
    </section>
  );
}
