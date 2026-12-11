import type { ComprobanteDto, PoliticaFiscal } from '@capaz/shared';
import { Boton } from '../../../shared/ui/boton.tsx';
import type { Extras } from '../contador/extras.ts';
import { registroDeCompras } from '../contador/declaracion/registros.ts';
import { rangoDelMes } from '../contador/logica.ts';
import { formularioVacio, type FormularioDeComprobante } from './formulario-comprobante.ts';
import { ListaDelPeriodo } from './lista-del-periodo.tsx';
import { diaDeAnotar } from './logica.ts';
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
};

export function PestanaDeCompras({ mes, extras, politica, puedeEditar, puedeAnular, alAbrirHoja, alAnular, alAnotar }: Props) {
  const registro = registroDeCompras(extras.comprobantes ?? [], extras.facturas ?? [], new Map(), rangoDelMes(mes));
  return (
    <div className="flex flex-col gap-4 pt-3">
      {puedeEditar ? (
        <>
          <TablaDeComprobantes key={`compra-${mes}`} sentido="compra" mes={mes} registro={registro} anotados={extras.comprobantes ?? []} politica={politica} fechaInicial={diaDeAnotar(mes)} alAnotar={alAnotar} />
          <div><Boton variante="fantasma" onClick={() => alAbrirHoja(formularioVacio('compra', diaDeAnotar(mes)))}>Anotar una compra con más detalle (nota de crédito, otra moneda…)</Boton></div>
        </>
      ) : null}
      <ListaDelPeriodo sentido="compra" lista={extras.comprobantes ?? []} mes={mes} puedeAnular={puedeAnular} alAnular={alAnular} />
    </div>
  );
}
