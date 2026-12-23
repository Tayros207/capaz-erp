import { centimosSchema, mesesEntre, pideRucDelComprador, tipoPorSerie, TIPOS_DE_COMPRA_CON_PROVEEDOR, type Centimos, type ComprobanteDto, type EntradaDe, type ReglaDeSerie, type TipoDeComprobante } from '@capaz/shared';
import type { Opcion } from '../../../shared/ui/selector-de-registro.tsx';
import { importesDeTotal } from './formulario-comprobante.ts';
import type { FilaDeRegistro } from '../contador/declaracion/registros.ts';

// La tabla de entrada rápida de comprobantes: una fila por línea, como la hoja de cálculo que llevan a mano. Sirve igual para
// compras y para ventas; lo que cambia de una empresa a otra (reglas de serie, tasa de IGV, plazo) viene de su política fiscal.
// Lógica pura: no sabe de pantallas ni de llamadas al servidor.

export type SentidoDeFila = 'compra' | 'venta';

export type FilaRapida = {
  /** Solo para que React distinga las filas; no viaja al servidor. */
  id: number;
  fecha: string;
  tipo: TipoDeComprobante;
  /** `true` si la persona eligió el tipo a mano: desde ahí la serie ya no lo cambia. */
  tipoElegido: boolean;
  /** Serie y número en un solo campo, tal como se lee en el papel: «F001-1234». */
  comprobante: string;
  /** El proveedor (compras) o el cliente (ventas). */
  tercero: Opcion | null;
  descripcion: string;
  /** Total con IGV, que es lo que dice el comprobante. */
  total: Centimos | null;
  /** «Salió con mi RUC»: solo se pregunta en boletas y tickets de compra. */
  conRuc: boolean;
  /** El número que se le puso de entrada (en ventas, el que sigue): mientras no cambie ni se escriba nada más, la fila cuenta como vacía. */
  sugerido: string;
  /** Por qué no se pudo anotar la última vez; vacío si no se ha intentado. */
  fallo: string;
};
export type ErroresDeFila = Partial<Record<'fecha' | 'comprobante' | 'tercero' | 'total', string>>;

/** Lo que cada tabla ofrece: las notas de crédito y de débito piden decir qué comprobante corrigen y van por la hoja con más detalle. */
export const TIPOS_EN_TABLA: Record<SentidoDeFila, readonly TipoDeComprobante[]> = {
  compra: ['01', '03', '12', '14', '00'],
  venta: ['01', '03', '12'],
};

export const filaNueva = (id: number, fecha: string, tipo: TipoDeComprobante = '01', comprobante = ''): FilaRapida => ({ id, fecha, tipo, tipoElegido: false, comprobante, tercero: null, descripcion: '', total: null, conRuc: false, sugerido: comprobante, fallo: '' });

/**
 * «F001-1234», «F001 1234» y «FCC1 N° 00315872» → serie y número. `null` si no se distinguen las dos partes.
 * El número se deja como se escribió: el contrato le quita los ceros a la izquierda.
 */
export function separarComprobante(texto: string): { serie: string; numero: string } | null {
  const limpio = texto.trim().toUpperCase().replace(/\s+N\s*[°º.]\s*/, ' ');
  const m = /^([A-Z0-9]{1,20})[\s-]+(\d{1,20})$/.exec(limpio);
  return m ? { serie: m[1] as string, numero: m[2] as string } : null;
}

/** Factura, boleta y «otro» son los tipos que se reconocen por la serie; ticket, recibo y notas los elige la persona. */
const SIGUEN_A_LA_SERIE: readonly TipoDeComprobante[] = ['01', '03', '00'];

/** El tipo que corresponde a la serie escrita según las reglas de la empresa; si no se entiende o la persona ya eligió, se queda el actual. */
export function tipoSugerido(f: Pick<FilaRapida, 'comprobante' | 'tipo' | 'tipoElegido'>, reglas: readonly ReglaDeSerie[], sentido: SentidoDeFila): TipoDeComprobante {
  if (f.tipoElegido || !SIGUEN_A_LA_SERIE.includes(f.tipo)) return f.tipo;
  const c = separarComprobante(f.comprobante);
  const sugerido = c && tipoPorSerie(c.serie, reglas);
  return sugerido && TIPOS_EN_TABLA[sentido].includes(sugerido) ? sugerido : f.tipo;
}

/** «E001-908» → «E001-909», con los mismos ceros a la izquierda. Vacío si no se entiende. */
export function siguienteDe(comprobante: string): string {
  const c = separarComprobante(comprobante);
  if (!c) return '';
  const siguiente = String(BigInt(c.numero) + 1n);
  return `${c.serie}-${siguiente.padStart(c.numero.length, '0')}`;
}

/**
 * El número que sigue en las ventas: el de la serie con el último comprobante del tipo (por fecha y número), sin ignorar los
 * anulados porque conservan su correlativo. Vacío si todavía no hay ninguno de ese tipo.
 */
export function siguienteDeVentas(comprobantes: readonly Pick<ComprobanteDto, 'sentido' | 'tipo' | 'serie' | 'numero' | 'fechaEmision'>[], tipo: TipoDeComprobante): string {
  const ultimo = comprobantes
    .filter((c) => c.sentido === 'venta' && c.tipo === tipo)
    .reduce<(typeof comprobantes)[number] | null>((mejor, c) => (mejor === null || c.fechaEmision > mejor.fechaEmision || (c.fechaEmision === mejor.fechaEmision && c.serie === mejor.serie && BigInt(c.numero) > BigInt(mejor.numero)) ? c : mejor), null);
  return ultimo ? siguienteDe(`${ultimo.serie}-${ultimo.numero}`) : '';
}

/** Una fila sin nada escrito no se anota ni se revisa. Una fila con solo el número sugerido tampoco. */
export const estaVacia = (f: FilaRapida): boolean => (f.comprobante.trim() === '' || f.comprobante.trim() === f.sugerido) && f.total === null && f.tercero === null && f.descripcion.trim() === '';

/** ¿Este comprobante lleva a la otra parte? Las facturas de compra y las de venta sí: sin su RUC no hay crédito ni declaración. */
export const pideTercero = (tipo: TipoDeComprobante, sentido: SentidoDeFila): boolean => (sentido === 'venta' ? tipo === '01' : (TIPOS_DE_COMPRA_CON_PROVEEDOR as readonly string[]).includes(tipo));

type Contexto = {
  sentido: SentidoDeFila;
  /** El mes de declaración que se está anotando (`AAAA-MM`). */
  mes: string;
  /** Cuántos meses después de la emisión se puede declarar (de la política de la empresa). */
  mesesParaUsarCredito: number;
};

export function validarFila(f: FilaRapida, c: Contexto): ErroresDeFila {
  const e: ErroresDeFila = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha)) e.fecha = 'Indica la fecha de emisión.';
  else {
    const atraso = mesesEntre(f.fecha.slice(0, 7), c.mes);
    if (atraso < 0) e.fecha = 'Esta fecha es de un mes posterior al que estás anotando.';
    else if (atraso > c.mesesParaUsarCredito) e.fecha = `Pasaron más de ${c.mesesParaUsarCredito} meses desde la emisión: ya no se puede declarar en este mes.`;
  }
  if (!separarComprobante(f.comprobante)) e.comprobante = 'Escribe la serie y el número, por ejemplo F001-1234.';
  if (pideTercero(f.tipo, c.sentido) && !f.tercero) e.tercero = c.sentido === 'compra' ? 'Elige o crea el proveedor.' : 'Elige o crea el cliente.';
  if (f.total === null || f.total <= 0) e.total = 'Anota el total con IGV.';
  return e;
}

/** Base e IGV de un total con la tasa elegida (milésimas de punto: 18 % = 18000). Sin tasa, todo va como base. */
export function repartoDeTotal(total: Centimos, tasaIgv: number | null): { base: number; igv: number } {
  if (tasaIgv === null || tasaIgv <= 0) return { base: total, igv: 0 };
  return importesDeTotal(total, tasaIgv);
}

/** Un comprobante ya listo para anotar: lo que puede venir en varias filas, una por cada producto de la misma factura. */
export type Grupo = { filas: FilaRapida[]; tipo: TipoDeComprobante; serie: string; numero: string; fecha: string; tercero: Opcion | null; total: Centimos; descripcion: string; conRuc: boolean };

const sinCeros = (n: string) => n.replace(/^0+(?=\d)/, '');

/** Qué comprobante es la fila, para saber qué filas son uno solo. En compras cuenta el proveedor; `null` si no se entiende la serie y el número. */
export function claveDeComprobante(f: Pick<FilaRapida, 'tipo' | 'comprobante' | 'tercero'>, sentido: SentidoDeFila): string | null {
  const c = separarComprobante(f.comprobante);
  return c ? [f.tipo, c.serie, sinCeros(c.numero), sentido === 'compra' ? (f.tercero?.id ?? '') : ''].join('|') : null;
}

/**
 * Las filas con el mismo comprobante son un solo comprobante: en la hoja de cálculo cada producto de una factura va en su
 * propia fila, pero SUNAT ve una factura con un solo total. Se suman los totales y se juntan las descripciones.
 * En compras, el mismo número de otro proveedor es otro comprobante. Las filas a medias (sin serie, sin total) no entran.
 */
export function agruparPorComprobante(filas: readonly FilaRapida[], sentido: SentidoDeFila): Grupo[] {
  const grupos = new Map<string, FilaRapida[]>();
  for (const f of filas) {
    const clave = claveDeComprobante(f, sentido);
    if (!clave || f.total === null || f.total <= 0) continue;
    grupos.set(clave, [...(grupos.get(clave) ?? []), f]);
  }
  return [...grupos.values()].map((lista) => {
    const primera = lista[0] as FilaRapida;
    const c = separarComprobante(primera.comprobante) as { serie: string; numero: string };
    return {
      filas: lista,
      tipo: primera.tipo,
      serie: c.serie,
      numero: c.numero,
      fecha: primera.fecha,
      tercero: lista.find((f) => f.tercero)?.tercero ?? null,
      total: centimosSchema.parse(lista.reduce((s, f) => s + (f.total ?? 0), 0)),
      conRuc: lista.some((f) => f.conRuc),
      descripcion: [...new Set(lista.map((f) => f.descripcion.trim()).filter(Boolean))].join(' · ').slice(0, 500),
    };
  });
}

const textoParaComparar = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Los comprobantes con dos filas iguales (mismo importe y misma descripción). Como las filas de una factura se suman, una fila
 * copiada dos veces infla el total y el IGV, y en una hoja de cálculo es un error que pasa sin que nadie lo note. Puede ser un
 * producto que de verdad va dos veces, por eso solo se avisa.
 */
export function gruposConFilasIguales(grupos: readonly Grupo[]): Grupo[] {
  return grupos.filter((g) => {
    const vistas = new Set<string>();
    return g.filas.some((f) => {
      const clave = `${f.total}|${textoParaComparar(f.descripcion)}`;
      if (vistas.has(clave)) return true;
      vistas.add(clave);
      return false;
    });
  });
}

/**
 * Los comprobantes que ya se pueden anotar: los que no tienen ninguna fila con error. Si un producto de la factura está mal
 * escrito, la factura espera entera: anotarla sin esa fila dejaría un total que no es el del papel.
 */
export function gruposParaAnotar(filas: readonly FilaRapida[], errores: ReadonlyMap<number, ErroresDeFila>, sentido: SentidoDeFila): Grupo[] {
  const conError = (f: FilaRapida) => Object.keys(errores.get(f.id) ?? {}).length > 0;
  const esperan = new Set(filas.filter(conError).map((f) => claveDeComprobante(f, sentido)));
  return agruparPorComprobante(filas.filter((f) => !conError(f)), sentido).filter((g) => !esperan.has(claveDeComprobante(g.filas[0] as FilaRapida, sentido)));
}

/** Un mismo comprobante en filas con fechas distintas no se puede juntar: se avisa en cada una. */
export function erroresDeGrupos(grupos: readonly Grupo[]): Map<number, ErroresDeFila> {
  const errores = new Map<number, ErroresDeFila>();
  for (const g of grupos) {
    if (new Set(g.filas.map((f) => f.fecha)).size > 1) for (const f of g.filas) errores.set(f.id, { fecha: 'Este comprobante está en otra fila con otra fecha: un comprobante tiene una sola.' });
  }
  return errores;
}

/** Lo que se envía a `comprobante_registrar`. Si la fecha no es del mes que se anota, se declara en este mes (compras que llegaron tarde). */
export function argumentosDeGrupo(g: Grupo, c: { sentido: SentidoDeFila; mes: string; tasaIgv: number | null }): EntradaDe<'comprobante_registrar'> {
  const { base, igv } = repartoDeTotal(g.total, c.tasaIgv);
  return {
    sentido: c.sentido,
    tipo: g.tipo,
    serie: g.serie,
    numero: g.numero,
    fechaEmision: g.fecha,
    baseCentimos: base,
    igvCentimos: igv,
    noGravadoCentimos: 0,
    moneda: 'PEN',
    ...(g.fecha.slice(0, 7) !== c.mes && { periodo: c.mes }),
    ...(g.tercero && { contactoId: g.tercero.id }),
    ...(c.sentido === 'compra' && pideRucDelComprador(g.tipo) && { conRucDelComprador: g.conRuc }),
    ...(g.descripcion && { notas: g.descripcion }),
  };
}

/**
 * Lo que dice el registro del mes: cuántos comprobantes suman y cuánto. Los anulados salen en cero y no cuentan; los que están en
 * otra moneda sin tipo de cambio no suman, pero se cuentan aparte para que el total no engañe. `deCompras` son los que vienen de
 * facturas del módulo Compras (ya incluidos en el total).
 */
export function totalesDelRegistro(registro: readonly FilaDeRegistro[]): { cantidad: number; total: number; base: number; igv: number; deCompras: number; sinSumar: number } {
  const vivas = registro.filter((f) => !f.anulado);
  const suman = vivas.filter((f) => f.suma);
  return {
    cantidad: suman.length,
    total: suman.reduce((s, f) => s + f.totalCentimos, 0),
    base: suman.reduce((s, f) => s + f.baseCentimos, 0),
    igv: suman.reduce((s, f) => s + f.igvCentimos, 0),
    deCompras: suman.filter((f) => f.fuente === 'compras').length,
    sinSumar: vivas.length - suman.length,
  };
}
