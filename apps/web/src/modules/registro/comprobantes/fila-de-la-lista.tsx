import { Link } from 'react-router';
import { NOMBRES_DE_COMPROBANTE, type ComprobanteDto, type FacturaDto } from '@capaz/shared';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Insignia } from '../../../shared/ui/insignia.tsx';
import { comprobanteDe, type FilaDeRegistro } from '../contador/declaracion/registros.ts';
import type { AccionDeFactura } from './formulario-de-factura.ts';
import { enlaceDeFactura, importeEnMoneda } from './logica.ts';

// Una fila de «En el registro del mes»: un comprobante (se puede anular) o una factura que viene de Compras (solo se lee, y desde
// aquí se puede declarar en otro mes o anotar con su tipo de cambio).

const ENLACE = 'font-medium text-accion underline';

export type PropsDeFila = {
  f: FilaDeRegistro;
  mes: string;
  comprobante: ComprobanteDto | undefined;
  factura: FacturaDto | undefined;
  repetida: boolean;
  puedeAnular: boolean;
  puedeAnotar: boolean;
  /** Si tiene acceso al módulo Compras: sin él, no se le manda a una pantalla que no puede abrir. */
  veCompras: boolean;
  alAnular: (c: ComprobanteDto) => void;
  alAnotarFactura: (f: FacturaDto, accion: AccionDeFactura) => void;
};

function Insignias({ f, mes, repetida }: Pick<PropsDeFila, 'f' | 'mes' | 'repetida'>) {
  const deCompras = f.fuente === 'compras';
  return (
    <>
      {deCompras ? <Insignia tono="info">Viene de Compras</Insignia> : null}
      {!f.suma ? <> <Insignia tono="aviso">No suma: falta el tipo de cambio</Insignia></> : null}
      {repetida ? <> <Insignia tono="peligro">¿Repetida?</Insignia></> : null}
      {!deCompras && f.fecha.slice(0, 7) !== mes ? <> <Insignia tono="info">Emitido el {f.fecha.split('-').reverse().join('/')}</Insignia></> : null}
    </>
  );
}

function Acciones({ f, comprobante, factura, puedeAnular, puedeAnotar, veCompras, alAnular, alAnotarFactura }: Omit<PropsDeFila, 'mes' | 'repetida'>) {
  if (f.fuente !== 'compras') return puedeAnular && comprobante ? <Boton variante="fantasma" onClick={() => alAnular(comprobante)}>Anular</Boton> : null;
  if (!factura) return null;
  return (
    <>
      {puedeAnotar ? <Boton variante="fantasma" onClick={() => alAnotarFactura(factura, f.suma ? 'otro_mes' : 'tipo_de_cambio')}>{f.suma ? 'Declarar en otro mes' : 'Anotar con tipo de cambio'}</Boton> : null}
      {veCompras ? <Link to={enlaceDeFactura(factura)} className={ENLACE}>{factura.ordenCodigo ? `Ver la orden ${factura.ordenCodigo}` : 'Ver en Compras'}</Link> : null}
    </>
  );
}

export function FilaDeLaLista(p: PropsDeFila) {
  const { f } = p;
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
      <span className="min-w-0 break-words">
        {NOMBRES_DE_COMPROBANTE[f.tipo]} {comprobanteDe(f)}{f.contacto ? ` · ${f.contacto}` : ''} · <span className="whitespace-nowrap tabular-nums">{importeEnMoneda(f.totalCentimos, f.moneda)}</span>{' '}
        <Insignias f={f} mes={p.mes} repetida={p.repetida} />
      </span>
      <span className="inline-flex flex-wrap items-center gap-2"><Acciones {...p} /></span>
    </li>
  );
}
