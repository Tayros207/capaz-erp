import { codigoDeDocumento, completitudDelMes, ingresosHastaElMes, SELLO_DE_ESTIMADO, NOMBRES_DE_COMPROBANTE, NOMBRES_DE_REGIMEN, type Completitud, type ComprobanteDto, type FacturaDto, type MovimientoDto, type PedidoDeListaDto, type Regimen } from '@capaz/shared';
import type { Hoja } from '../../../../shared/formato/xlsx/libro.ts';
import { alertasFiscales, type AlertaFiscal } from './alertas.ts';
import { liquidar, type Liquidacion } from './liquidacion.ts';
import { nombreDelMes } from '../../logica-cobertura.ts';
import { registroDeComprasDe, registroDeVentas, type FilaDeRegistro } from './registros.ts';

// Las hojas del borrador de declaración: registro de ventas, registro de compras, liquidación y lo que hay que revisar.
// Es un borrador para revisar con el contador: no está presentado a SUNAT ni reemplaza al SIRE.

/** `tasaDeRentaMilesimas`: la tasa del pago a cuenta que dice el contador (1 % = 1000); nulo = la del régimen. */
export type OpcionesDeDeclaracion = { regimen: Regimen; saldoAFavorCentimos: number; tasaDeRentaMilesimas?: number | null };
export type EntradaDeDeclaracion = {
  mes: string;
  rango: { desde: string; hasta: string };
  comprobantes: readonly ComprobanteDto[];
  facturas: readonly FacturaDto[] | null;
  /** Las facturas de Compras anuladas (id → número), para avisar de un comprobante que viene de una. */
  facturasAnuladas?: ReadonlyMap<string, string> | null;
  pedidos: readonly PedidoDeListaDto[] | null;
  movimientos: readonly MovimientoDto[];
  documentos: ReadonlyMap<string, string> | null;
  fiscal: { razonSocial: string | null; ruc: string | null } | null;
  opciones: OpcionesDeDeclaracion;
};

export type Declaracion = { ventas: FilaDeRegistro[]; compras: FilaDeRegistro[]; liquidacion: Liquidacion; alertas: AlertaFiscal[]; completitud: Completitud };

export const AVISO_DE_BORRADOR = 'Borrador para revisar con tu contador: no está presentado a SUNAT ni reemplaza al SIRE.';

export function armarDeclaracion(e: EntradaDeDeclaracion): Declaracion {
  const ventas = registroDeVentas(e.comprobantes, e.rango);
  const compras = registroDeComprasDe({ comprobantes: e.comprobantes, facturas: e.facturas, documentos: e.documentos }, e.rango);
  // Lo vendido desde enero: pasadas las 300 UIT la renta del MYPE Tributario cambia. Es la misma cuenta que «Tributos del mes».
  const acumulado = { ingresosCentimos: ingresosHastaElMes(e.comprobantes, e.mes), anio: Number(e.mes.slice(0, 4)) };
  return {
    ventas,
    compras,
    completitud: completitudDelMes({ ventas, compras, comprobantes: e.comprobantes, pedidos: e.pedidos }),
    liquidacion: liquidar(ventas, compras, e.opciones.regimen, e.opciones.saldoAFavorCentimos, e.opciones.tasaDeRentaMilesimas ?? null, acumulado),
    alertas: alertasFiscales({ ventas, compras, pedidos: e.pedidos ?? [], comprobantes: e.comprobantes, movimientos: e.movimientos, regimen: e.opciones.regimen, fiscal: e.fiscal, facturasAnuladas: e.facturasAnuladas }),
  };
}

const tipoYDocumento = (f: FilaDeRegistro) => [codigoDeDocumento(f.documentoTipo), f.documentoNumero ?? ''] as const;

function columnasDeRegistro(tercero: string): Hoja['columnas'] {
  return [
    { titulo: 'Fecha de emisión', tipo: 'fecha', ancho: 14 }, { titulo: 'Tipo', tipo: 'texto', ancho: 7 }, { titulo: 'Comprobante', tipo: 'texto', ancho: 20 }, { titulo: 'Tipo de documento', tipo: 'texto', ancho: 11 },
    { titulo: 'N.º de documento', tipo: 'texto', ancho: 15 }, { titulo: tercero, tipo: 'texto', ancho: 30 },
    { titulo: 'Base gravada', tipo: 'soles', ancho: 15, total: true }, { titulo: 'IGV', tipo: 'soles', ancho: 14, total: true }, { titulo: 'Exonerado, inafecto o no gravado', tipo: 'soles', ancho: 18, total: true },
    { titulo: 'Total', tipo: 'soles', ancho: 15, total: true }, { titulo: 'Moneda', tipo: 'texto', ancho: 9 }, { titulo: 'Tipo de cambio', tipo: 'texto', ancho: 11 }, { titulo: 'Corrige a', tipo: 'texto', ancho: 16 }, { titulo: 'Situación', tipo: 'texto', ancho: 26 },
  ];
}

function situacion(f: FilaDeRegistro): string {
  if (f.anulado) return 'Anulado (va en cero)';
  if (!f.suma) return `En ${f.moneda} sin tipo de cambio: no suma`;
  // Una compra que se declara después del mes en que se emitió: se dice de cuándo es, para que el contador no la busque en su mes.
  if (f.periodo !== f.fecha.slice(0, 7)) return `Emitida en ${nombreDelMes(f.fecha.slice(0, 7))} de ${f.fecha.slice(0, 4)}`;
  return f.fuente === 'compras' ? 'Desde Compras' : '';
}

function filaDe(f: FilaDeRegistro) {
  const [tipoDoc, numeroDoc] = tipoYDocumento(f);
  const suma = f.suma;
  return [f.fecha, f.tipo, `${f.serie}-${f.numero}`, tipoDoc === '-' ? '' : tipoDoc, numeroDoc, f.contacto, suma ? f.baseCentimos : null, suma ? f.igvCentimos : null, suma ? f.noGravadoCentimos : null, suma ? f.totalCentimos : null, f.moneda, f.tipoCambioMilesimas ? (f.tipoCambioMilesimas / 1000).toFixed(3) : '', f.modifica, situacion(f)];
}

const LEYENDA_DE_TIPOS = `Tipos: ${Object.entries(NOMBRES_DE_COMPROBANTE).map(([c, n]) => `${c} ${n}`).join(', ')}. Las notas de crédito restan.`;

function hojaDeRegistro(nombre: string, titulo: string, tercero: string, filas: readonly FilaDeRegistro[], notas: string[], extra: string): Hoja {
  return { nombre, titulo, notas: [...notas, AVISO_DE_BORRADOR, extra, 'Los importes están en soles; lo que venía en otra moneda se pasó con el tipo de cambio de la columna.', LEYENDA_DE_TIPOS], columnas: columnasDeRegistro(tercero), filas: filas.map(filaDe) };
}

const porcentaje = (milesimas: number) => `${(milesimas / 1000).toLocaleString('es-PE', { maximumFractionDigits: 2 })} %`;

function hojaDeLiquidacion(l: Liquidacion, completitud: Completitud, notas: string[]): Hoja {
  const renta = l.tasaDeRentaMilesimas === null ? 'No se calcula: el Nuevo RUS paga una cuota fija.' : `${porcentaje(l.tasaDeRentaMilesimas)} de los ingresos netos. Si no la cambiaste, es la de referencia de ${NOMBRES_DE_REGIMEN[l.regimen]}: confírmala con tu contador (el coeficiente puede ser otro).`;
  const filas: Array<[string, number | null, string]> = [
    ['Ventas: base gravada', l.ventasBaseCentimos, 'Suma del registro de ventas, con las notas de crédito restando.'],
    ['Ventas: exoneradas, inafectas o no gravadas', l.ventasNoGravadoCentimos, ''],
    ['IGV de las ventas (débito fiscal)', l.igvDeVentasCentimos, 'IGV del registro de ventas.'],
    ['Compras: base gravada', l.comprasBaseCentimos, 'Suma del registro de compras.'],
    ['IGV de las compras con crédito fiscal', l.igvDeComprasCentimos, 'Solo facturas, notas y recibos de servicios públicos. La boleta y el ticket no dan crédito.'],
    ['IGV de compras sin crédito fiscal', l.igvSinCreditoCentimos, 'Boletas, tickets y otros: no se resta.'],
    ['Saldo a favor de meses anteriores', l.saldoAFavorAnteriorCentimos, 'Lo indicaste tú al descargar.'],
    ['IGV estimado por pagar', l.igvPorPagarCentimos, 'IGV de ventas − crédito de compras − saldo a favor anterior (mínimo cero).'],
    ['Saldo a favor para el mes siguiente', l.saldoAFavorSiguienteCentimos, 'Si el crédito supera al débito.'],
    ['Ingresos netos del mes', l.ingresosNetosCentimos, 'Base gravada + no gravado de las ventas.'],
    ['Pago a cuenta de renta estimado', l.pagoACuentaCentimos, renta],
    ['Total estimado a pagar', l.totalAPagarCentimos, 'IGV por pagar + pago a cuenta de renta. Es una estimación: la cifra final es la del formulario de SUNAT.'],
  ];
  return {
    nombre: 'Liquidación IGV-Renta',
    titulo: `Cuánto toca pagar · ${NOMBRES_DE_REGIMEN[l.regimen]}`,
    notas: [...notas, ...(completitud.completo ? [] : [`INCOMPLETO, no uses este total: ${completitud.falta.join(' ')}`]), SELLO_DE_ESTIMADO, AVISO_DE_BORRADOR, ...(l.filasSinSumar > 0 ? [`${l.filasSinSumar} comprobante(s) en otra moneda sin tipo de cambio no están sumados.`] : [])],
    columnas: [{ titulo: 'Concepto', tipo: 'texto', ancho: 48 }, { titulo: 'Importe', tipo: 'soles', ancho: 16 }, { titulo: 'Cómo sale', tipo: 'texto', ancho: 80 }],
    filas,
    sinFiltro: true,
  };
}

function hojaDeRevision(alertas: readonly AlertaFiscal[], notas: string[]): Hoja {
  return {
    nombre: 'Revisar antes de declarar',
    titulo: 'Lo que conviene revisar',
    notas,
    columnas: [{ titulo: 'Nivel', tipo: 'texto', ancho: 12 }, { titulo: 'Qué revisar', tipo: 'texto', ancho: 90 }, { titulo: 'Cuáles', tipo: 'texto', ancho: 80 }],
    filas: alertas.length === 0 ? [['—', 'Nada pendiente: el borrador no tiene avisos.', '']] : alertas.map((a) => [a.nivel === 'bloqueante' ? 'Revisar ya' : 'Aviso', a.texto, a.detalle.join(' · ')]),
    sinFiltro: true,
  };
}

/** Las cuatro hojas del borrador de declaración. */
export const hojasDeDeclaracion = (d: Declaracion, notas: string[]): Hoja[] => [
  hojaDeRegistro('Registro de ventas', 'Registro de ventas del mes', 'Cliente', d.ventas, notas, 'Son los comprobantes anotados en Capaz, en el mes en que se declaran, no los pedidos.'),
  hojaDeRegistro('Registro de compras', 'Registro de compras del mes', 'Proveedor', d.compras, notas, d.compras.some((f) => f.fuente === 'compras')
      ? 'Comprobantes anotados más las facturas registradas en Compras (una factura anotada de las dos formas cuenta una vez).'
      : 'Son los comprobantes anotados en Capaz, en el mes en que se declaran.'),
  hojaDeLiquidacion(d.liquidacion, d.completitud, notas),
  hojaDeRevision(d.alertas, notas),
];
