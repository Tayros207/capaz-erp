import type { ComprobanteDto, FacturaDto, PoliticaFiscal } from '@capaz/shared';
import { Boton } from '../../../shared/ui/boton.tsx';
import type { Extras } from '../contador/extras.ts';
import { idsDePosiblesRepetidas, registroDeComprasDe } from '../contador/declaracion/registros.ts';
import { rangoDelMes } from '../contador/logica.ts';
import { formularioDeCorreccion, formularioVacio, type FormularioDeComprobante } from './formulario-comprobante.ts';
import { formularioDeFactura, type AccionDeFactura } from './formulario-de-factura.ts';
import { ListaDelPeriodo } from './lista-del-periodo.tsx';
import { diaDeAnotar, type EstadoDeFacturas } from './logica.ts';
import { TablaDeComprobantes } from './tabla-de-comprobantes.tsx';

// Compras: las facturas, boletas y recibos que recibiste. Aquí se anotan; lo que se paga de IGV lo calcula la declaración.

type Props = {
  mes: string;
  extras: Extras;
  politica: PoliticaFiscal;
  puedeEditar: boolean;
  puedeAnular: boolean;
  alAbrirHoja: (f: FormularioDeComprobante) => void;
  alAnular: (c: ComprobanteDto) => void;
  alAnotar: () => void;
  /** Qué pasó con las facturas del módulo Compras al armar el registro: de eso depende lo que se avisa y si se ofrece el enlace. */
  facturas: EstadoDeFacturas;
};

const AVISOS: Record<'sin_acceso' | 'error', string> = {
  sin_acceso: 'Tu empresa también registra facturas de proveedor en Compras y no tienes acceso a ese módulo: lo que ves aquí no las incluye. Pide acceso a quien administra tu empresa.',
  error: 'No se pudieron leer las facturas de Compras: el total puede quedarse corto.',
};

export function PestanaDeCompras({ mes, extras, politica, puedeEditar, puedeAnular, alAbrirHoja, alAnular, alAnotar, facturas }: Props) {
  const comprobantes = extras.comprobantes ?? [];
  const registro = registroDeComprasDe({ comprobantes, facturas: extras.facturas, documentos: extras.documentos }, rangoDelMes(mes));
  const porId = {
    comprobantes: new Map(comprobantes.map((c) => [c.id, c])),
    facturas: new Map((extras.facturas ?? []).map((f): [string, FacturaDto] => [f.id, f])),
  };
  const anotarFactura = (f: FacturaDto, accion: AccionDeFactura) => alAbrirHoja(formularioDeFactura(f, { documento: extras.documentos?.get(f.proveedorId), accion, politica }));
  return (
    <div className="flex flex-col gap-4 pt-3">
      {puedeEditar ? (
        <>
          <TablaDeComprobantes key={`compra-${mes}`} sentido="compra" mes={mes} registro={registro} anotados={comprobantes} politica={politica} fechaInicial={diaDeAnotar(mes)} alAnotar={alAnotar} />
          <div><Boton variante="fantasma" onClick={() => alAbrirHoja(formularioVacio('compra', diaDeAnotar(mes)))}>Anotar una compra con más detalle (nota de crédito, otra moneda…)</Boton></div>
        </>
      ) : null}
      {facturas === 'sin_acceso' || facturas === 'error' ? <p role="status" className="text-sm text-aviso">{AVISOS[facturas]}</p> : null}
      <ListaDelPeriodo
        registro={registro} comprobantes={porId.comprobantes} facturas={porId.facturas} repetidas={idsDePosiblesRepetidas(registro)} mes={mes}
        puedeAnular={puedeAnular} puedeAnotar={puedeEditar} veCompras={facturas === 'leidas'} alAnular={alAnular} alCorregir={puedeEditar ? (c) => alAbrirHoja(formularioDeCorreccion(c)) : undefined} alAnotarFactura={anotarFactura}
      />
    </div>
  );
}
