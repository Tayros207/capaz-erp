import type { EstadoDePedido, FacturaDto, PedidoDeListaDto } from '@capaz/shared';
import type { Hoja } from '../../../shared/formato/xlsx/libro.ts';
import { nombreDelMes } from '../logica-cobertura.ts';
import { textoDelTrabajo } from '../logica-trabajos.ts';
import { periodosDeFacturas, type Extras } from './extras.ts';

// Las ventas (pedidos del mes) y las facturas de proveedor, con su IGV.

const ESTADO: Record<EstadoDePedido, string> = { borrador: 'Borrador', confirmado: 'Confirmado', en_proceso: 'En proceso', listo: 'Listo', entregado: 'Entregado', cancelado: 'Cancelado' };

function hojaDeVentas({ pedidos, documentos, cobros }: Extras & { pedidos: readonly PedidoDeListaDto[] }, notas: string[]): Hoja {
  return {
    nombre: 'Ventas',
    titulo: 'Ventas del mes (pedidos confirmados)',
    notas: [...notas, 'Salen de Pedidos, como están hoy. No son las boletas ni las facturas emitidas. Lo cobrado es al día de la descarga.'],
    columnas: [
      { titulo: 'Fecha', tipo: 'fecha', ancho: 12 }, { titulo: 'Pedido', tipo: 'texto', ancho: 16 }, { titulo: 'Cliente', tipo: 'texto', ancho: 28 }, { titulo: 'RUC / DNI', tipo: 'texto', ancho: 17 },
      { titulo: 'Trabajo', tipo: 'texto', ancho: 46 }, { titulo: 'Estado', tipo: 'texto', ancho: 12 },
      { titulo: 'Sin IGV', tipo: 'soles', ancho: 15, total: true }, { titulo: 'IGV', tipo: 'soles', ancho: 14, total: true }, { titulo: 'Total', tipo: 'soles', ancho: 15, total: true },
      { titulo: 'Cobrado', tipo: 'soles', ancho: 15, total: true }, { titulo: 'Falta cobrar', tipo: 'soles', ancho: 15, total: true },
    ],
    filas: pedidos.map((p) => [p.fecha, p.codigo, p.clienteNombre, documentos?.get(p.clienteId) ?? '', textoDelTrabajo(p) ?? '', ESTADO[p.estado], p.subtotalCentimos, p.igvCentimos, p.totalCentimos, cobros?.get(p.id)?.abonadoCentimos ?? null, cobros?.get(p.id)?.saldoCentimos ?? null]),
  };
}

/** Lo que no está en soles no entra en las columnas que suman: se escribe aparte con su moneda. */
function filaDeFactura(f: FacturaDto, documentos: Extras['documentos'], periodos: ReadonlyMap<string, string>) {
  const soles = f.moneda === 'PEN';
  const periodo = periodos.get(f.id);
  return [
    f.fecha, f.comprobante, f.proveedorNombre, documentos?.get(f.proveedorId) ?? '', f.ordenCodigo ?? '', f.venceEl,
    // Solo se dice cuando la factura se declara en un mes que no es el de su fecha.
    periodo && periodo !== f.fecha.slice(0, 7) ? `${nombreDelMes(periodo)} de ${periodo.slice(0, 4)}` : '',
    soles ? f.subtotalCentimos : null, soles ? f.igvCentimos : null, soles ? f.totalCentimos : null,
    soles ? '' : `${f.moneda} ${(f.totalCentimos / 100).toFixed(2)} (IGV ${(f.igvCentimos / 100).toFixed(2)})`,
  ];
}

function hojaDeCompras(facturas: readonly FacturaDto[], documentos: Extras['documentos'], periodos: ReadonlyMap<string, string>, notas: string[]): Hoja {
  return {
    nombre: 'Facturas de compra',
    titulo: 'Facturas de proveedores del mes',
    notas: [...notas, 'Las registradas en Compras, por la fecha de la factura. Las anuladas no salen. «Se declara en» dice el mes del registro de compras cuando no es el de la fecha.'],
    columnas: [
      { titulo: 'Fecha', tipo: 'fecha', ancho: 12 }, { titulo: 'Comprobante', tipo: 'texto', ancho: 18 }, { titulo: 'Proveedor', tipo: 'texto', ancho: 30 }, { titulo: 'RUC / DNI', tipo: 'texto', ancho: 17 },
      { titulo: 'Orden de compra', tipo: 'texto', ancho: 18 }, { titulo: 'Vence', tipo: 'fecha', ancho: 12 }, { titulo: 'Se declara en', tipo: 'texto', ancho: 18 },
      { titulo: 'Sin IGV', tipo: 'soles', ancho: 15, total: true }, { titulo: 'IGV', tipo: 'soles', ancho: 14, total: true }, { titulo: 'Total', tipo: 'soles', ancho: 15, total: true },
      { titulo: 'En otra moneda', tipo: 'texto', ancho: 28 },
    ],
    filas: facturas.map((f) => filaDeFactura(f, documentos, periodos)),
  };
}

/** Las dos hojas, solo de lo que se pudo leer. Sin filas salen igual: «no hubo» también es un dato. */
export const hojasFiscales = (e: Extras, notas: string[]): Hoja[] => [
  ...(e.pedidos ? [hojaDeVentas({ ...e, pedidos: e.pedidos }, notas)] : []),
  ...(e.facturas ? [hojaDeCompras(e.facturas, e.documentos, periodosDeFacturas(e.comprobantes ?? []), notas)] : []),
];
