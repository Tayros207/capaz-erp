import { centimosSchema, igvEsperado, rucEsValido, separarTotalConIgv, TIPOS_DE_COMPRA, TIPOS_DE_COMPRA_CON_PROVEEDOR, TIPOS_DE_VENTA, type Centimos, type EntradaDe, type PedidoDeListaDto, type TipoDeComprobante } from '@capaz/shared';
import type { Opcion } from '../../../../shared/ui/selector-de-registro.tsx';

// El formulario para anotar un comprobante: lo que se escribe, cómo se revisa y qué se envía. Lógica pura.

export type FormularioDeComprobante = {
  sentido: 'venta' | 'compra';
  tipo: TipoDeComprobante;
  serie: string;
  numero: string;
  fecha: string;
  contacto: Opcion | null;
  base: Centimos | null;
  igv: Centimos | null;
  noGravado: Centimos | null;
  moneda: 'PEN' | 'USD' | 'EUR';
  /** Soles por unidad de moneda, tal como se escribe: «3.715». */
  tipoCambio: string;
  modificaTipo: TipoDeComprobante;
  modificaSerie: string;
  modificaNumero: string;
  /** De dónde se anota: un pedido (viene con importes y cliente). */
  origen: { tipo: 'pedido'; id: string; codigo: string } | null;
  notas: string;
  /** Algo que revisar de lo precargado (por ejemplo, un pedido con productos con y sin IGV). */
  aviso: string;
};
export type ErroresDeComprobante = Partial<Record<'contacto' | 'serie' | 'numero' | 'fecha' | 'base' | 'igv' | 'tipoCambio' | 'modificaSerie' | 'modificaNumero', string>>;

export const tiposDelSentido = (sentido: FormularioDeComprobante['sentido']): readonly TipoDeComprobante[] => (sentido === 'venta' ? TIPOS_DE_VENTA : TIPOS_DE_COMPRA);
export const esNota = (tipo: string): boolean => tipo === '07' || tipo === '08';

export function formularioVacio(sentido: FormularioDeComprobante['sentido'], hoy: string): FormularioDeComprobante {
  return { sentido, tipo: '01', serie: '', numero: '', fecha: hoy, contacto: null, base: null, igv: null, noGravado: null, moneda: 'PEN', tipoCambio: '', modificaTipo: '01', modificaSerie: '', modificaNumero: '', origen: null, notas: '', aviso: '' };
}

/** Diferencia de IGV que se tolera al repartir un pedido en base gravada y no gravada: S/ 0.10. */
const TOLERANCIA_DEL_PEDIDO_CENTIMOS = 10;

/**
 * Cómo se reparte lo de un pedido entre base gravada y no gravado. Los precios del pedido ya incluyen el IGV: un pedido sin
 * IGV es todo no gravado, y uno con IGV parcial (productos con y sin IGV) separa la base gravada a partir de su IGV.
 */
export function repartoDePedido(subtotalCentimos: number, igvCentimos: number): { base: number; igv: number; noGravado: number; mixto: boolean } {
  if (igvCentimos <= 0) return { base: 0, igv: 0, noGravado: subtotalCentimos, mixto: false };
  if (Math.abs(igvCentimos - igvEsperado(subtotalCentimos)) <= TOLERANCIA_DEL_PEDIDO_CENTIMOS) return { base: subtotalCentimos, igv: igvCentimos, noGravado: 0, mixto: false };
  const base = Math.min(subtotalCentimos, Math.round((igvCentimos * 1000) / 180));
  return { base, igv: igvCentimos, noGravado: subtotalCentimos - base, mixto: true };
}

/** Desde un pedido: el cliente y los importes ya vienen; factura si el cliente tiene RUC, boleta si no. */
export function formularioDePedido(p: Pick<PedidoDeListaDto, 'id' | 'codigo' | 'clienteId' | 'clienteNombre' | 'subtotalCentimos' | 'igvCentimos'>, documento: string | undefined, hoy: string): FormularioDeComprobante {
  const numero = documento?.replace(/^\D+\s*/, '') ?? '';
  const conRuc = documento?.startsWith('RUC') === true && rucEsValido(numero);
  const r = repartoDePedido(p.subtotalCentimos, p.igvCentimos);
  return {
    ...formularioVacio('venta', hoy),
    tipo: conRuc ? '01' : '03',
    contacto: { id: p.clienteId, nombre: p.clienteNombre, ...(documento && { detalle: documento }) },
    base: centimosSchema.parse(r.base),
    igv: centimosSchema.parse(r.igv),
    noGravado: r.noGravado > 0 ? centimosSchema.parse(r.noGravado) : null,
    origen: { tipo: 'pedido', id: p.id, codigo: p.codigo },
    aviso: r.mixto ? 'Este pedido mezcla productos con y sin IGV: separé lo gravado de lo que no lleva IGV. Confírmalo con el comprobante.' : r.noGravado > 0 ? 'Este pedido no lleva IGV: el importe va como exonerado o inafecto. Confírmalo con el comprobante.' : '',
  };
}

/** Si escribes el total con IGV, Capaz separa la base y el IGV al 18 %; luego puedes corregirlos. */
export const importesDeTotal = (total: number): { base: Centimos; igv: Centimos } => {
  const r = separarTotalConIgv(total);
  return { base: centimosSchema.parse(r.baseCentimos), igv: centimosSchema.parse(r.igvCentimos) };
};

/** «3.715» → 3715 milésimas; `null` si no es un número positivo de hasta tres decimales. */
export function milesimasDeTexto(texto: string): number | null {
  const limpio = texto.trim().replace(',', '.');
  if (!/^\d{1,2}(\.\d{1,3})?$/.test(limpio)) return null;
  const m = Math.round(Number(limpio) * 1000);
  return m > 0 ? m : null;
}

export function validarComprobante(f: FormularioDeComprobante): ErroresDeComprobante {
  const e: ErroresDeComprobante = {};
  if (f.sentido === 'compra' && !f.contacto && (TIPOS_DE_COMPRA_CON_PROVEEDOR as readonly string[]).includes(f.tipo)) e.contacto = 'Elige el proveedor: sin él no se distingue de otro con la misma serie y número.';
  if (!/^[A-Za-z0-9-]{1,20}$/.test(f.serie.trim())) e.serie = 'La serie lleva letras y números, por ejemplo F001.';
  if (!/^[0-9]{1,20}$/.test(f.numero.trim())) e.numero = 'El número lleva solo dígitos.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha)) e.fecha = 'Indica la fecha de emisión.';
  if (f.base === null) e.base = 'Anota la base sin IGV (puede ser 0).';
  if (f.igv === null) e.igv = 'Anota el IGV (puede ser 0).';
  if (f.moneda !== 'PEN' && f.tipoCambio.trim() !== '' && milesimasDeTexto(f.tipoCambio) === null) e.tipoCambio = 'El tipo de cambio es un número como 3.715.';
  if (esNota(f.tipo)) {
    if (!/^[A-Za-z0-9-]{1,20}$/.test(f.modificaSerie.trim())) e.modificaSerie = 'Indica la serie del comprobante que corriges.';
    if (!/^[0-9]{1,20}$/.test(f.modificaNumero.trim())) e.modificaNumero = 'Indica su número.';
  }
  return e;
}

export function argumentosDeComprobante(f: FormularioDeComprobante): EntradaDe<'comprobante_registrar'> {
  const nota = esNota(f.tipo);
  const tipoCambio = f.moneda !== 'PEN' ? milesimasDeTexto(f.tipoCambio) : null;
  return {
    sentido: f.sentido,
    tipo: f.tipo,
    serie: f.serie.trim().toUpperCase(),
    numero: f.numero.trim(),
    fechaEmision: f.fecha,
    baseCentimos: f.base ?? 0,
    igvCentimos: f.igv ?? 0,
    noGravadoCentimos: f.noGravado ?? 0,
    moneda: f.moneda,
    ...(f.contacto && { contactoId: f.contacto.id }),
    ...(tipoCambio !== null && { tipoCambioMilesimas: tipoCambio }),
    ...(nota && { modificaTipo: f.modificaTipo, modificaSerie: f.modificaSerie.trim().toUpperCase(), modificaNumero: f.modificaNumero.trim() }),
    ...(f.origen && { origenTipo: f.origen.tipo, origenId: f.origen.id }),
    ...(f.notas.trim() && { notas: f.notas.trim() }),
  };
}

/** «1.5» → 1500 milésimas de punto porcentual (el 0 vale: pagos a cuenta suspendidos). Vacío = la tasa del régimen; algo inválido = error. */
export function leerTasa(texto: string): { valor: number | null; error?: string } {
  if (texto.trim() === '') return { valor: null };
  const n = Number(texto.trim().replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n <= 30 ? { valor: Math.round(n * 1000) } : { valor: null, error: 'Escribe un porcentaje entre 0 y 30, por ejemplo 1.5.' };
}
