import { useState } from 'react';
import { Link } from 'react-router';
import { NOMBRES_DE_COMPROBANTE, type ComprobanteDto, type FacturaDto } from '@capaz/shared';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Icono } from '../../../shared/ui/icono.tsx';
import { Insignia } from '../../../shared/ui/insignia.tsx';
import { comprobanteDe, type FilaDeRegistro } from '../contador/declaracion/registros.ts';
import { FichaDeLaCompra } from './compra/ficha-de-la-compra.tsx';
import { admiteEnlaces } from './compra/logica-de-la-compra.ts';
import { DetalleDeFila } from './detalle-de-fila.tsx';
import type { AccionDeFactura } from './formulario-de-factura.ts';
import { enlaceDeFactura, importeEnMoneda } from './logica.ts';

// Una fila de «En el registro del mes»: un comprobante (se abre para verlo y ahí se edita o se elimina) o una factura que viene de Compras (solo se lee, y desde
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
  /** Solo si además puede anotar: corregir anula el anterior y guarda el nuevo. */
  alCorregir?: ((c: ComprobanteDto) => void) | undefined;
  alAnotarFactura: (f: FacturaDto, accion: AccionDeFactura) => void;
};

function Insignias({ f, mes, repetida }: Pick<PropsDeFila, 'f' | 'mes' | 'repetida'>) {
  const deCompras = f.fuente === 'compras';
  return (
    <>
      {deCompras ? <Insignia tono="info">Viene de Compras</Insignia> : null}
      {!f.suma ? <Insignia tono="aviso">No suma: falta el tipo de cambio</Insignia> : null}
      {repetida ? <Insignia tono="peligro">¿Repetida?</Insignia> : null}
      {!deCompras && f.fecha.slice(0, 7) !== mes ? <Insignia tono="info">Emitido el {f.fecha.split('-').reverse().join('/')}</Insignia> : null}
    </>
  );
}

function Acciones({ f, comprobante, factura, puedeAnular, puedeAnotar, veCompras, alAnular, alCorregir, alAnotarFactura }: Omit<PropsDeFila, 'mes' | 'repetida'>) {
  if (f.fuente !== 'compras') {
    if (!puedeAnular || !comprobante) return null;
    return (
      <>
        {alCorregir ? <Boton variante="secundario" icono="editar" onClick={() => alCorregir(comprobante)}>Editar</Boton> : null}
        <Boton variante="fantasma" icono="borrar" onClick={() => alAnular(comprobante)}>Eliminar</Boton>
      </>
    );
  }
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
  // El almacén y el pago se leen al abrir la fila, no todos de golpe.
  const [abierta, setAbierta] = useState(false);
  return (
    <li className="text-sm">
      <details className="group min-w-0" onToggle={(e) => e.target === e.currentTarget && setAbierta(e.currentTarget.open)}>
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-3 py-2.5 hover:bg-superficie-alta group-open:bg-superficie-alta [&::-webkit-details-marker]:hidden">
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="font-medium break-words text-texto">{f.contacto || NOMBRES_DE_COMPROBANTE[f.tipo]}</span>
            <span className="text-texto-suave">
              <span>{NOMBRES_DE_COMPROBANTE[f.tipo]} {comprobanteDe(f)}</span> · <span className="whitespace-nowrap tabular-nums">{f.fecha.split('-').reverse().join('/')}</span>
            </span>
            <span className="flex flex-wrap gap-1 empty:hidden"><Insignias f={f} mes={p.mes} repetida={p.repetida} /></span>
          </span>
          <span className="font-semibold whitespace-nowrap text-texto tabular-nums">{importeEnMoneda(f.totalCentimos, f.moneda)}</span>
          <Icono nombre="flecha-abajo" className="text-texto-suave transition-transform group-open:rotate-180" />
        </summary>
        <div className="px-3 pb-3">
          <DetalleDeFila f={f} comprobante={p.comprobante} factura={p.factura} />
          {abierta && p.comprobante && admiteEnlaces(p.comprobante) ? <FichaDeLaCompra comprobante={p.comprobante} /> : null}
          <div className="mt-2 flex flex-wrap items-center justify-end gap-2"><Acciones {...p} /></div>
        </div>
      </details>
    </li>
  );
}
