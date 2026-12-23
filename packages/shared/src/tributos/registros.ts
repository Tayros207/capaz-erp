import { esNotaDeCredito, rucEsValido, type TipoDeComprobante } from '../contratos/fiscal.js';
import { ORIGEN_FACTURA_DE_PROVEEDOR, type ComprobanteDto } from '../contratos/registro-comprobantes.js';
import { periodoDeComprobante } from '../contratos/registro-politica.js';
import type { DocumentoDeCompras } from '../contratos/compras-operaciones.js';

// Los registros de ventas y de compras del mes, armados con los comprobantes anotados. Lógica pura.
// Una nota de crédito resta. Un comprobante anulado sale con ceros (así el correlativo no tiene huecos). Lo que está en
// otra moneda se pasa a soles solo si tiene tipo de cambio; si no, sale marcado y no suma.

export type FilaDeRegistro = {
  /** El del comprobante o el de la factura de Compras de donde sale la fila. */
  id: string;
  fecha: string;
  /** El mes (`AAAA-MM`) en que se declara; es el de la fecha salvo una compra que se anotó para un mes posterior. */
  periodo: string;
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
  /** ¿Salió con el RUC de la empresa? `null` = nadie lo anotó. */
  conRucDelComprador: boolean | null;
  proveedorEsNuevoRus: boolean;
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
    id: c.id,
    fecha: c.fechaEmision,
    periodo: periodoDeComprobante(c),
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
    conRucDelComprador: c.conRucDelComprador,
    proveedorEsNuevoRus: c.contactoEsNuevoRus,
  };
}

/** Un documento registrado en Compras, con el tipo que se le puso allá: una boleta no descuenta IGV. Su proveedor trae el documento que se leyó de los contactos. */
export function filaDeFacturaDeCompras(f: DocumentoDeCompras, documento: { tipo: string | null; numero: string | null } | undefined): FilaDeRegistro {
  const suma = f.moneda === 'PEN';
  return {
    id: f.id,
    fecha: f.fecha,
    periodo: f.fecha.slice(0, 7),
    tipo: f.tipo,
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
    conRucDelComprador: f.conRucDelComprador,
    proveedorEsNuevoRus: f.proveedorEsNuevoRus,
  };
}

/** Anulado porque se anotó mal: no sale en el registro (un comprobante dado de baja sí, en cero). */
const seAnotoMal = (c: Pick<ComprobanteDto, 'estado' | 'anulacion'>) => c.estado === 'anulado' && c.anulacion === 'error';

/** Del primer al último día de un mes `AAAA-MM`. */
export function rangoDelMes(mes: string): { desde: string; hasta: string } {
  const [a, m] = mes.split('-').map(Number) as [number, number];
  return { desde: `${mes}-01`, hasta: new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10) };
}
/** Los doce `AAAA-MM` de un año. */
export const mesesDelAnio = (anio: number): string[] => Array.from({ length: 12 }, (_, i) => `${anio}-${String(i + 1).padStart(2, '0')}`);

const dentro = (fecha: string, r: { desde: string; hasta: string }) => fecha >= r.desde && fecha <= r.hasta;
/** Un comprobante se declara en su periodo, que es el mes de la emisión salvo que se haya anotado tarde. */
const delPeriodo = (c: ComprobanteDto, r: { desde: string }) => periodoDeComprobante(c) === r.desde.slice(0, 7);
const porFecha = (a: FilaDeRegistro, b: FilaDeRegistro) => a.fecha.localeCompare(b.fecha) || a.serie.localeCompare(b.serie) || a.numero.localeCompare(b.numero, undefined, { numeric: true });

export const registroDeVentas = (comprobantes: readonly ComprobanteDto[], rango: { desde: string; hasta: string }): FilaDeRegistro[] =>
  comprobantes.filter((c) => c.sentido === 'venta' && !seAnotoMal(c) && delPeriodo(c, rango)).map(filaDeComprobante).sort(porFecha);

/** «RUC 20123456789» → tipo y número, para poder validarlos. */
export function separarDocumento(texto: string): { tipo: string | null; numero: string | null } {
  const [etiqueta = '', numero = ''] = [texto.slice(0, texto.lastIndexOf(' ')), texto.slice(texto.lastIndexOf(' ') + 1)];
  const tipo = etiqueta.startsWith('RUC') ? 'ruc' : etiqueta.startsWith('DNI') ? 'dni' : etiqueta.startsWith('Carné') ? 'ce' : etiqueta.startsWith('Pasaporte') ? 'pasaporte' : etiqueta ? 'otro' : null;
  return { tipo, numero: numero || null };
}

/** «SERIE|número» sin espacios, en mayúsculas y sin ceros a la izquierda; `null` si el número no son solo dígitos (no se puede comparar). */
export function claveDeNumero(f: Pick<FilaDeRegistro, 'serie' | 'numero'>): string | null {
  const numero = f.numero.trim();
  if (!/^\d+$/.test(numero)) return null;
  return `${f.serie.replace(/\s+/g, '').toUpperCase()}|${numero.replace(/^0+(?=\d)/, '')}`;
}

/**
 * Cómo se reconoce la misma factura venga de donde venga: por el proveedor (su id o, si el RUC es válido, su RUC: un proveedor
 * creado dos veces tiene dos ids y un solo RUC), la serie sin espacios y el número sin ceros a la izquierda. El tipo no cuenta:
 * lo mismo da si se anotó como factura que como «otro». Un número que no son solo dígitos no se reconoce.
 */
function clavesDeCompra(f: Pick<FilaDeRegistro, 'contactoId' | 'documentoTipo' | 'documentoNumero' | 'serie' | 'numero'>): string[] {
  const resto = claveDeNumero(f);
  if (resto === null) return [];
  return [
    ...(f.contactoId ? [`id:${f.contactoId}|${resto}`] : []),
    ...(f.documentoTipo === 'ruc' && f.documentoNumero && rucEsValido(f.documentoNumero) ? [`ruc:${f.documentoNumero}|${resto}`] : []),
  ];
}

/**
 * Lo que ya está anotado como comprobante y, por tanto, esconde a la factura de Compras: lo que nació de esa factura (por su id, sin
 * importar cómo se escribieron los datos) y lo que coincide con ella. Cuenta también lo dado de baja, que sigue en el registro con
 * ceros: si no, la factura volvería a sumar entera. Una nota de crédito o de débito nunca es la factura.
 */
function yaAnotadas(compras: readonly ComprobanteDto[]): { deFactura: ReadonlySet<string>; claves: ReadonlySet<string> } {
  const deFactura = new Set<string>();
  const claves = new Set<string>();
  for (const c of compras) {
    if (c.origenTipo === ORIGEN_FACTURA_DE_PROVEEDOR && c.origenId) deFactura.add(c.origenId);
    if (c.tipo === '07' || c.tipo === '08') continue;
    for (const k of clavesDeCompra(filaDeComprobante(c))) claves.add(k);
  }
  return { deFactura, claves };
}

/**
 * Los comprobantes de compra del periodo más las facturas de Compras del mes. Si una factura de Compras ya está anotada como
 * comprobante, cuenta una sola vez: gana el comprobante, esté en el periodo que esté.
 */
export function registroDeCompras(
  comprobantes: readonly ComprobanteDto[],
  facturas: readonly DocumentoDeCompras[],
  documentos: ReadonlyMap<string, { tipo: string | null; numero: string | null }>,
  rango: { desde: string; hasta: string },
): FilaDeRegistro[] {
  const compras = comprobantes.filter((c) => c.sentido === 'compra' && !seAnotoMal(c));
  const hay = yaAnotadas(compras);
  const deCompras = facturas
    .filter((f) => !f.anuladoEn && dentro(f.fecha, rango))
    .map((f) => filaDeFacturaDeCompras(f, documentos.get(f.proveedorId)))
    .filter((f) => !hay.deFactura.has(f.id) && !clavesDeCompra(f).some((k) => hay.claves.has(k)));
  return compras.filter((c) => delPeriodo(c, rango)).map(filaDeComprobante).concat(deCompras).sort(porFecha);
}

/** Lo mismo con los documentos tal como los lee la pantalla («RUC 20…»). La pestaña de Compras y la declaración arman el registro con esto, para que nunca difieran. */
export function registroDeComprasDe(
  e: { comprobantes: readonly ComprobanteDto[]; facturas: readonly DocumentoDeCompras[] | null; documentos: ReadonlyMap<string, string> | null },
  rango: { desde: string; hasta: string },
): FilaDeRegistro[] {
  const docs = new Map([...(e.documentos ?? [])].map(([id, texto]) => [id, separarDocumento(texto)]));
  return registroDeCompras(e.comprobantes, e.facturas ?? [], docs, rango);
}

/** Diferencia de total con que dos comprobantes de igual serie y número se tienen por el mismo: S/ 0.10. */
const TOLERANCIA_DEL_TOTAL_CENTIMOS = 10;
const tieneRuc = (f: FilaDeRegistro): boolean => f.documentoTipo === 'ruc' && !!f.documentoNumero && rucEsValido(f.documentoNumero);

/**
 * Pares de compras que parecen la misma factura anotada dos veces con proveedores distintos: igual serie y número (sin ceros) y,
 * o bien el mismo RUC en dos contactos, o bien el mismo total (con S/ 0.10 de tolerancia) y proveedores que no son el mismo.
 * No se adivina cuál es la buena: las dos cuentan y se avisa. Las notas de crédito y de débito no entran.
 */
export function posiblesRepetidas(compras: readonly FilaDeRegistro[]): [FilaDeRegistro, FilaDeRegistro][] {
  const porNumero = new Map<string, FilaDeRegistro[]>();
  for (const f of compras) {
    const clave = f.anulado || f.tipo === '07' || f.tipo === '08' ? null : claveDeNumero(f);
    if (clave) porNumero.set(clave, [...(porNumero.get(clave) ?? []), f]);
  }
  const pares: [FilaDeRegistro, FilaDeRegistro][] = [];
  for (const grupo of porNumero.values()) {
    for (const [i, a] of grupo.entries()) {
      for (const b of grupo.slice(i + 1)) {
        const mismoContacto = !!a.contactoId && a.contactoId === b.contactoId;
        const mismoRuc = tieneRuc(a) && tieneRuc(b) && a.documentoNumero === b.documentoNumero;
        const mismoTotal = Math.abs(a.totalCentimos - b.totalCentimos) <= TOLERANCIA_DEL_TOTAL_CENTIMOS;
        if ((mismoRuc && !mismoContacto) || (!mismoContacto && !mismoRuc && mismoTotal)) pares.push([a, b]);
      }
    }
  }
  return pares;
}

/** Los `id` de las filas que forman parte de una posible repetida, para marcarlas en la lista. */
export const idsDePosiblesRepetidas = (compras: readonly FilaDeRegistro[]): Set<string> => new Set(posiblesRepetidas(compras).flat().map((f) => f.id));
