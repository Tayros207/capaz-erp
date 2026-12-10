import { TIPOS_DE_COMPRA_CON_PROVEEDOR, type Centimos, type EntradaDe, type TipoDeComprobante } from '@capaz/shared';
import type { Opcion } from '../../../../shared/ui/selector-de-registro.tsx';
import { importesDeTotal } from './formulario-comprobante.ts';
import type { FilaDeRegistro } from './registros.ts';

// La tabla de entrada rápida de compras: una fila por comprobante, como la hoja de cálculo que llevan a mano.
// Lógica pura: no sabe de pantallas ni de llamadas al servidor.

export type FilaRapida = {
  /** Solo para que React distinga las filas; no viaja al servidor. */
  id: number;
  fecha: string;
  tipo: TipoDeComprobante;
  /** Serie y número en un solo campo, tal como se lee en el papel: «F008-27864». */
  comprobante: string;
  proveedor: Opcion | null;
  descripcion: string;
  /** Total con IGV, que es lo que dice el comprobante. */
  total: Centimos | null;
  /** Por qué no se pudo anotar la última vez; vacío si no se ha intentado. */
  fallo: string;
};
export type ErroresDeFila = Partial<Record<'fecha' | 'comprobante' | 'proveedor' | 'total', string>>;

export const filaNueva = (id: number, fecha: string, tipo: TipoDeComprobante = '01'): FilaRapida => ({ id, fecha, tipo, comprobante: '', proveedor: null, descripcion: '', total: null, fallo: '' });

/**
 * «F008-27864», «F008 27864» y «FCC1 N° 08576672» → serie y número. `null` si no se distinguen las dos partes.
 * El número se deja como se escribió: el contrato le quita los ceros a la izquierda.
 */
export function separarComprobante(texto: string): { serie: string; numero: string } | null {
  const limpio = texto.trim().toUpperCase().replace(/\s+N\s*[°º.]\s*/, ' ');
  const m = /^([A-Z0-9]{1,20})[\s-]+(\d{1,20})$/.exec(limpio);
  return m ? { serie: m[1] as string, numero: m[2] as string } : null;
}

/** La boleta lleva serie que empieza con B; si la serie cambia, el tipo sugerido la sigue, pero solo entre factura y boleta. */
export function tipoSugerido(comprobante: string, actual: TipoDeComprobante): TipoDeComprobante {
  const c = separarComprobante(comprobante);
  if (!c) return actual;
  if (actual === '01' && c.serie.startsWith('B')) return '03';
  if (actual === '03' && !c.serie.startsWith('B')) return '01';
  return actual;
}

/** Una fila sin nada escrito no se anota ni se revisa. */
export const estaVacia = (f: FilaRapida): boolean => f.comprobante.trim() === '' && f.total === null && f.proveedor === null && f.descripcion.trim() === '';

export const pideProveedor = (tipo: TipoDeComprobante): boolean => (TIPOS_DE_COMPRA_CON_PROVEEDOR as readonly string[]).includes(tipo);

export function validarFila(f: FilaRapida): ErroresDeFila {
  const e: ErroresDeFila = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha)) e.fecha = 'Indica la fecha de emisión.';
  if (!separarComprobante(f.comprobante)) e.comprobante = 'Escribe la serie y el número, por ejemplo F008-27864.';
  if (pideProveedor(f.tipo) && !f.proveedor) e.proveedor = 'Elige o crea el proveedor.';
  if (f.total === null || f.total <= 0) e.total = 'Anota el total con IGV.';
  return e;
}

/** Base e IGV de un total con la tasa elegida (milésimas de punto: 18 % = 18000). Sin tasa, todo va como base. */
export function repartoDeTotal(total: Centimos, tasaIgv: number | null): { base: number; igv: number } {
  if (tasaIgv === null || tasaIgv <= 0) return { base: total, igv: 0 };
  return importesDeTotal(total, tasaIgv);
}

/** Lo que se envía a `comprobante_registrar`; `null` si la fila todavía no tiene serie, número y total. */
export function argumentosDeFila(f: FilaRapida, tasaIgv: number | null): EntradaDe<'comprobante_registrar'> | null {
  const c = separarComprobante(f.comprobante);
  if (!c || f.total === null || f.total <= 0) return null;
  const { base, igv } = repartoDeTotal(f.total, tasaIgv);
  return {
    sentido: 'compra',
    tipo: f.tipo,
    serie: c.serie,
    numero: c.numero,
    fechaEmision: f.fecha,
    baseCentimos: base,
    igvCentimos: igv,
    noGravadoCentimos: 0,
    moneda: 'PEN',
    ...(f.proveedor && { contactoId: f.proveedor.id }),
    ...(f.descripcion.trim() && { notas: f.descripcion.trim().slice(0, 500) }),
  };
}

/** Lo ya anotado en el registro de compras del mes: cuántos comprobantes y cuánto suman. Los anulados salen en cero y no cuentan. */
export function totalesDelRegistro(compras: readonly FilaDeRegistro[]): { cantidad: number; total: number; base: number; igv: number } {
  const vivas = compras.filter((f) => !f.anulado && f.suma);
  return {
    cantidad: vivas.length,
    total: vivas.reduce((s, f) => s + f.totalCentimos, 0),
    base: vivas.reduce((s, f) => s + f.baseCentimos, 0),
    igv: vivas.reduce((s, f) => s + f.igvCentimos, 0),
  };
}
