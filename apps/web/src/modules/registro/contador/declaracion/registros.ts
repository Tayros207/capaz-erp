import { esNotaDeCredito, periodoDeComprobante, type ComprobanteDto, type FacturaDto, type TipoDeComprobante } from '@capaz/shared';

// Los registros de ventas y de compras del mes, armados con los comprobantes anotados. Lógica pura.
// Una nota de crédito resta. Un comprobante anulado sale con ceros (así el correlativo no tiene huecos). Lo que está en
// otra moneda se pasa a soles solo si tiene tipo de cambio; si no, sale marcado y no suma.

export type FilaDeRegistro = {
  fecha: string;
  tipo: TipoDeComprobante;
  serie: string;
  numero: string;
  contactoId: string | null;
  contacto: string;
  documentoTipo: string | null;
  documentoNumero: string | null;
  /** Importes en soles y con el signo del comprobante (la nota de crédito va negativa). */
  baseCentimos: number;
  igvCentimos: number;
  noGravadoCentimos: number;
  totalCentimos: number;
  moneda: string;
  tipoCambioMilesimas: number | null;
  /** `false` si no está en soles y no tiene tipo de cambio: sus importes no suman. */
  suma: boolean;
  anulado: boolean;
  fuente: 'comprobante' | 'compras';
  origenTipo: string | null;
  origenId: string | null;
  /** «F001-125» del comprobante que corrige una nota; vacío en los demás. */
  modifica: string;
};

export const comprobanteDe = (f: Pick<FilaDeRegistro, 'serie' | 'numero'>): string => `${f.serie}-${f.numero}`;

const aSoles = (centimos: number, tipoCambioMilesimas: number | null): number => (tipoCambioMilesimas === null ? centimos : Math.round((centimos * tipoCambioMilesimas) / 1000));

export function filaDeComprobante(c: ComprobanteDto): FilaDeRegistro {
  const enSoles = c.moneda === 'PEN';
  const suma = enSoles || c.tipoCambioMilesimas !== null;
  const signo = esNotaDeCredito(c.tipo) ? -1 : 1;
  const importe = (v: number) => (c.estado === 'anulado' ? 0 : signo * aSoles(v, enSoles ? null : c.tipoCambioMilesimas));
  const base = importe(c.baseCentimos);
  const igv = importe(c.igvCentimos);
  const noGravado = importe(c.noGravadoCentimos);
  return {
    fecha: c.fechaEmision,
    tipo: c.tipo,
    serie: c.serie,
    numero: c.numero,
    contactoId: c.contactoId,
    contacto: c.contactoNombre ?? '',
    documentoTipo: c.contactoDocumentoTipo,
    documentoNumero: c.contactoDocumentoNumero,
    baseCentimos: base,
    igvCentimos: igv,
    noGravadoCentimos: noGravado,
    // La suma de las partes ya convertidas, para que el total siempre cuadre al céntimo.
    totalCentimos: base + igv + noGravado,
    moneda: c.moneda,
    tipoCambioMilesimas: c.tipoCambioMilesimas,
    suma: c.estado === 'anulado' || suma,
    anulado: c.estado === 'anulado',
    fuente: 'comprobante',
    origenTipo: c.origenTipo,
    origenId: c.origenId,
    modifica: c.modificaSerie && c.modificaNumero ? `${c.modificaSerie}-${c.modificaNumero}` : '',
  };
}

/** Una factura registrada en Compras es una factura (01); su proveedor trae el documento que se leyó de los contactos. */
export function filaDeFacturaDeCompras(f: FacturaDto, documento: { tipo: string | null; numero: string | null } | undefined): FilaDeRegistro {
  const suma = f.moneda === 'PEN';
  return {
    fecha: f.fecha,
    tipo: '01',
    serie: f.serie,
    numero: f.numero,
    contactoId: f.proveedorId,
    contacto: f.proveedorNombre,
    documentoTipo: documento?.tipo ?? null,
    documentoNumero: documento?.numero ?? null,
    baseCentimos: f.subtotalCentimos,
    igvCentimos: f.igvCentimos,
    noGravadoCentimos: 0,
    totalCentimos: f.totalCentimos,
    moneda: f.moneda,
    tipoCambioMilesimas: null,
    suma,
    anulado: false,
    fuente: 'compras',
    origenTipo: null,
    origenId: null,
    modifica: '',
  };
}

/** Anulado porque se anotó mal: no sale en el registro (un comprobante dado de baja sí, en cero). */
const seAnotoMal = (c: Pick<ComprobanteDto, 'estado' | 'anulacion'>) => c.estado === 'anulado' && c.anulacion === 'error';

const clave = (f: Pick<FilaDeRegistro, 'contactoId' | 'tipo' | 'serie' | 'numero'>) => `${f.contactoId ?? ''}|${f.tipo}|${f.serie.toUpperCase()}|${f.numero.replace(/^0+/, '')}`;
const dentro = (fecha: string, r: { desde: string; hasta: string }) => fecha >= r.desde && fecha <= r.hasta;
/** Un comprobante se declara en su periodo, que es el mes de la emisión salvo que se haya anotado tarde. */
const delPeriodo = (c: ComprobanteDto, r: { desde: string }) => periodoDeComprobante(c) === r.desde.slice(0, 7);
const porFecha = (a: FilaDeRegistro, b: FilaDeRegistro) => a.fecha.localeCompare(b.fecha) || a.serie.localeCompare(b.serie) || a.numero.localeCompare(b.numero, undefined, { numeric: true });

export const registroDeVentas = (comprobantes: readonly ComprobanteDto[], rango: { desde: string; hasta: string }): FilaDeRegistro[] =>
  comprobantes.filter((c) => c.sentido === 'venta' && !seAnotoMal(c) && delPeriodo(c, rango)).map(filaDeComprobante).sort(porFecha);

/**
 * Los comprobantes de compra del periodo más las facturas de Compras del mes. Si una factura de Compras ya está anotada como
 * comprobante (mismo proveedor, serie y número), cuenta una sola vez: gana el comprobante, esté en el periodo que esté.
 */
export function registroDeCompras(
  comprobantes: readonly ComprobanteDto[],
  facturas: readonly FacturaDto[],
  documentos: ReadonlyMap<string, { tipo: string | null; numero: string | null }>,
  rango: { desde: string; hasta: string },
): FilaDeRegistro[] {
  const compras = comprobantes.filter((c) => c.sentido === 'compra' && !seAnotoMal(c));
  const vistos = new Set(compras.filter((c) => c.estado === 'vigente').map((c) => clave(filaDeComprobante(c))));
  const deCompras = facturas.filter((f) => !f.anuladoEn && dentro(f.fecha, rango)).map((f) => filaDeFacturaDeCompras(f, documentos.get(f.proveedorId))).filter((f) => !vistos.has(clave(f)));
  return compras.filter((c) => delPeriodo(c, rango)).map(filaDeComprobante).concat(deCompras).sort(porFecha);
}
