import { centimosSchema, formatearSoles, igvEsperado, MAXIMO_DE_MESES_PARA_CREDITO, mesesEntre, ORIGEN_FACTURA_DE_PROVEEDOR, pideRucDelComprador, rucEsValido, separarTotalConIgv, tasaIgvReducida, TIPOS_DE_COMPRA, TIPOS_DE_COMPRA_CON_PROVEEDOR, TIPOS_DE_VENTA, type Centimos, type EntradaDe, type ComprobanteDto, type PedidoDeListaDto, type TipoDeComprobante } from '@capaz/shared';
import type { Opcion } from '../../../shared/ui/selector-de-registro.tsx';
import { TOLERANCIA_DE_IGV_CENTIMOS } from '../contador/declaracion/alertas.ts';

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
  /** Tasa de IGV en milésimas de punto (18 % = 18000); vacía = no se calcula el IGV solo. */
  tasaIgv: number | null;
  noGravado: Centimos | null;
  moneda: 'PEN' | 'USD' | 'EUR';
  /** Soles por unidad de moneda, tal como se escribe: «3.715». */
  tipoCambio: string;
  modificaTipo: TipoDeComprobante;
  modificaSerie: string;
  modificaNumero: string;
  /** De dónde se anota: un pedido o una factura de Compras (vienen con importes y proveedor o cliente). */
  origen: { tipo: 'pedido' | typeof ORIGEN_FACTURA_DE_PROVEEDOR; id: string; codigo: string } | null;
  /** El comprobante que se está corrigiendo; sin él, se anota uno nuevo. */
  corrige?: string;
  /** Mes en que se declara (`AAAA-MM`), solo en compras; vacío = el mes de la emisión. */
  periodo: string;
  /** «Salió con mi RUC», en boletas y tickets de compra. `null` = nadie lo anotó. */
  conRuc: boolean | null;
  notas: string;
  /** Algo que revisar de lo precargado (por ejemplo, un pedido con productos con y sin IGV). */
  aviso: string;
};
export type ErroresDeComprobante = Partial<Record<'contacto' | 'serie' | 'numero' | 'fecha' | 'periodo' | 'base' | 'igv' | 'tipoCambio' | 'modificaSerie' | 'modificaNumero', string>>;

/** El IGV: 18 %. */
export const TASA_IGV_POR_DEFECTO = 18_000;

export const tiposDelSentido = (sentido: FormularioDeComprobante['sentido']): readonly TipoDeComprobante[] => (sentido === 'venta' ? TIPOS_DE_VENTA : TIPOS_DE_COMPRA);
export const esNota = (tipo: string): boolean => tipo === '07' || tipo === '08';

export function formularioVacio(sentido: FormularioDeComprobante['sentido'], hoy: string): FormularioDeComprobante {
  return { sentido, tipo: '01', serie: '', numero: '', fecha: hoy, contacto: null, base: null, igv: null, tasaIgv: TASA_IGV_POR_DEFECTO, noGravado: null, moneda: 'PEN', tipoCambio: '', modificaTipo: '01', modificaSerie: '', modificaNumero: '', origen: null, periodo: '', conRuc: sentido === 'compra' ? false : null, notas: '', aviso: '' };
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

/** La tasa del formulario (milésimas de punto) como milésimas del total, que es como la cuenta el IGV: 18 % = 180. */
const sobreMil = (tasaIgv: number) => Math.round(tasaIgv / 100);

/** La tasa reducida de restaurantes y hoteles MYPE que regía en la fecha del comprobante, en milésimas de punto (10.5 % = 10500); `null` si no había. */
export function tasaReducidaEn(fecha: string): number | null {
  const t = tasaIgvReducida(fecha);
  return t === null ? null : t * 100;
}

/** La tasa reducida cambia con el año: la ayuda dice la que regía en la fecha del comprobante. */
export function ayudaDeLaTasa(fecha: string): string {
  const reducida = tasaReducidaEn(fecha);
  return `18 % es lo normal.${reducida === null ? '' : ` ${reducida / 1000} % si el proveedor es un restaurante u hotel MYPE.`} Vacío: el IGV lo escribes tú.`;
}

/** El IGV que corresponde a una base con esa tasa, al céntimo. */
export const igvConTasa = (base: number, tasaIgv: number): Centimos => centimosSchema.parse(igvEsperado(base, sobreMil(tasaIgv)));

/** Si escribes el total con IGV, Capaz separa la base y el IGV con la tasa elegida; luego puedes corregirlos. */
export const importesDeTotal = (total: number, tasaIgv: number = TASA_IGV_POR_DEFECTO): { base: Centimos; igv: Centimos } => {
  const r = separarTotalConIgv(total, sobreMil(tasaIgv));
  return { base: centimosSchema.parse(r.baseCentimos), igv: centimosSchema.parse(r.igvCentimos) };
};

const textoDeTasa = (tasaIgv: number) => `${(tasaIgv / 1000).toLocaleString('es-PE', { maximumFractionDigits: 3 })} %`;

/** El análisis en vivo de lo escrito: el total que resulta y si el IGV cuadra con la tasa. `null` mientras falte la base o el IGV. */
export function revisionDeImportes(f: Pick<FormularioDeComprobante, 'base' | 'igv' | 'noGravado' | 'tasaIgv'>): { cuadra: boolean | null; texto: string } | null {
  if (f.base === null || f.igv === null) return null;
  const total = f.base + f.igv + (f.noGravado ?? 0);
  const suma = `Total del comprobante: ${formatearSoles(total)}.`;
  if (f.tasaIgv === null) return { cuadra: null, texto: suma };
  const esperado = igvConTasa(f.base, f.tasaIgv);
  if (Math.abs(f.igv - esperado) <= TOLERANCIA_DE_IGV_CENTIMOS) return { cuadra: true, texto: `${suma} El IGV cuadra con ${textoDeTasa(f.tasaIgv)} de la base.` };
  return { cuadra: false, texto: `${suma} El IGV no cuadra: con ${textoDeTasa(f.tasaIgv)} de ${formatearSoles(f.base)} sería ${formatearSoles(esperado)} y escribiste ${formatearSoles(f.igv)}. Revísalo con el comprobante.` };
}

/** El formulario lleno con lo anotado. La tasa solo se propone si cuadra con su IGV: así no se recalcula por sorpresa. */
export function formularioDeCorreccion(c: ComprobanteDto): FormularioDeComprobante {
  const tasaIgv = [TASA_IGV_POR_DEFECTO, tasaReducidaEn(c.fechaEmision) ?? TASA_IGV_POR_DEFECTO].find((t) => Math.abs(igvConTasa(c.baseCentimos, t) - c.igvCentimos) <= TOLERANCIA_DE_IGV_CENTIMOS) ?? null;
  return {
    ...formularioVacio(c.sentido, c.fechaEmision),
    corrige: c.id,
    tipo: c.tipo,
    serie: c.serie,
    numero: c.numero,
    contacto: c.contactoId ? { id: c.contactoId, nombre: c.contactoNombre ?? '' } : null,
    base: centimosSchema.parse(c.baseCentimos),
    igv: centimosSchema.parse(c.igvCentimos),
    tasaIgv,
    noGravado: c.noGravadoCentimos > 0 ? centimosSchema.parse(c.noGravadoCentimos) : null,
    moneda: c.moneda,
    tipoCambio: c.tipoCambioMilesimas === null ? '' : String(c.tipoCambioMilesimas / 1000),
    ...(c.modificaTipo && { modificaTipo: c.modificaTipo as TipoDeComprobante }),
    modificaSerie: c.modificaSerie ?? '',
    modificaNumero: c.modificaNumero ?? '',
    periodo: c.periodo > c.fechaEmision.slice(0, 7) ? c.periodo : '',
    conRuc: c.conRucDelComprador,
    notas: c.notas ?? '',
  };
}

/** «3.715» → 3715 milésimas; `null` si no es un número positivo de hasta tres decimales. */
export function milesimasDeTexto(texto: string): number | null {
  const limpio = texto.trim().replace(',', '.');
  if (!/^\d{1,2}(\.\d{1,3})?$/.test(limpio)) return null;
  const m = Math.round(Number(limpio) * 1000);
  return m > 0 ? m : null;
}

/** El mes de declaración, si se pidió uno: nunca antes de la emisión ni más allá del plazo de la política. */
function errorDePeriodo(f: Pick<FormularioDeComprobante, 'sentido' | 'fecha' | 'periodo'>, mesesParaUsarCredito: number): string | undefined {
  if (f.sentido !== 'compra' || f.periodo === '' || !/^\d{4}-\d{2}-\d{2}$/.test(f.fecha)) return undefined;
  const emision = f.fecha.slice(0, 7);
  if (f.periodo < emision) return 'No se puede declarar antes del mes de emisión.';
  if (mesesEntre(emision, f.periodo) > mesesParaUsarCredito) return `Pasaron más de ${mesesParaUsarCredito} ${mesesParaUsarCredito === 1 ? 'mes' : 'meses'} desde la emisión: ya no se puede declarar en ese mes.`;
  return undefined;
}

export function validarComprobante(f: FormularioDeComprobante, mesesParaUsarCredito: number = MAXIMO_DE_MESES_PARA_CREDITO): ErroresDeComprobante {
  const e: ErroresDeComprobante = {};
  const periodo = errorDePeriodo(f, mesesParaUsarCredito);
  if (periodo) e.periodo = periodo;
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
    ...(f.sentido === 'compra' && f.periodo > f.fecha.slice(0, 7) && { periodo: f.periodo }),
    baseCentimos: f.base ?? 0,
    igvCentimos: f.igv ?? 0,
    noGravadoCentimos: f.noGravado ?? 0,
    moneda: f.moneda,
    ...(f.contacto && { contactoId: f.contacto.id }),
    ...(tipoCambio !== null && { tipoCambioMilesimas: tipoCambio }),
    ...(nota && { modificaTipo: f.modificaTipo, modificaSerie: f.modificaSerie.trim().toUpperCase(), modificaNumero: f.modificaNumero.trim() }),
    ...(f.origen && { origenTipo: f.origen.tipo, origenId: f.origen.id }),
    ...(f.sentido === 'compra' && f.conRuc !== null && pideRucDelComprador(f.tipo) && { conRucDelComprador: f.conRuc }),
    ...(f.notas.trim() && { notas: f.notas.trim() }),
  };
}
