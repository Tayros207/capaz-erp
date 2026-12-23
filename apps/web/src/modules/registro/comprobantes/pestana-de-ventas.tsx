import type { ComprobanteDto, FacturaDto, PoliticaFiscal } from '@capaz/shared';
import type { Extras } from '../contador/extras.ts';
import { registroDeVentas } from '../contador/declaracion/registros.ts';
import { rangoDelMes } from '../contador/logica.ts';
import { formularioDeCorreccion, formularioVacio, type FormularioDeComprobante } from './formulario-comprobante.ts';
import { ListaDelPeriodo } from './lista-del-periodo.tsx';
import { diaDeAnotar } from './logica.ts';
import { PedidosSinComprobante } from './pedidos-sin-comprobante.tsx';
import { AnotarDelMes } from './anotar-del-mes.tsx';
import { ResumenDelMes } from './resumen-del-mes.tsx';

// Ventas: las facturas y boletas que emitiste. Las que nacen de un pedido se completan desde el pedido; el resto se anota
// aquí con el número que sigue. Nada se emite desde Capaz: el comprobante ya existe en tu facturador.

// Las ventas no vienen de facturas de Compras: no hay nada que cruzar ni que anotar desde ahí.
const SIN_FACTURAS: ReadonlyMap<string, FacturaDto> = new Map<string, FacturaDto>();
const SIN_REPETIDAS: ReadonlySet<string> = new Set<string>();
const SIN_ACCION = (): void => undefined;

type Props = {
  mes: string;
  extras: Extras;
  politica: PoliticaFiscal;
  puedeEditar: boolean;
  puedeAnular: boolean;
  alAbrirHoja: (f: FormularioDeComprobante) => void;
  alAnular: (c: ComprobanteDto) => void;
  alAnotar: (anotados: readonly ComprobanteDto[]) => void;
};

export function PestanaDeVentas({ mes, extras, politica, puedeEditar, puedeAnular, alAbrirHoja, alAnular, alAnotar }: Props) {
  const comprobantes = extras.comprobantes ?? [];
  const registro = registroDeVentas(comprobantes, rangoDelMes(mes));
  const porId = new Map(comprobantes.map((c) => [c.id, c]));
  const dia = diaDeAnotar(mes);
  return (
    <div className="flex flex-col gap-4 pt-3">
      <PedidosSinComprobante extras={extras} dia={dia} puedeAnotar={puedeEditar} alAnotar={alAbrirHoja} />
      <ResumenDelMes registro={registro} sentido="venta" />
      {puedeEditar ? (
          <AnotarDelMes key={`venta-${mes}`} sentido="venta" mes={mes} registro={registro} anotados={comprobantes} politica={politica} fechaInicial={dia} alAnotar={alAnotar} alAbrirDetallada={() => alAbrirHoja(formularioVacio('venta', dia))} />
      ) : null}
      <ListaDelPeriodo registro={registro} comprobantes={porId} facturas={SIN_FACTURAS} repetidas={SIN_REPETIDAS} mes={mes} puedeAnular={puedeAnular} puedeAnotar={false} veCompras={false} alAnular={alAnular} alCorregir={puedeEditar ? (c) => alAbrirHoja(formularioDeCorreccion(c)) : undefined} alAnotarFactura={SIN_ACCION} />
    </div>
  );
}
