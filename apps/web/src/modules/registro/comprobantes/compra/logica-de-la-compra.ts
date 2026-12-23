import {
  costoUnitarioDe, debeIrPorBanco, formatearSoles, NOMBRES_DE_COMPROBANTE, ORIGEN_COMPROBANTE, ORIGEN_FACTURA_DE_PROVEEDOR, referenciaDeComprobante, repartirTotal, totalEnSoles,
  type Centimos, type ComprobanteDto, type EntradaDe, type FacturaDto, type MovimientoDeInsumoDto, type PagoDeCompraDto,
} from '@capaz/shared';
import type { Opcion } from '../../../../shared/ui/selector-de-registro.tsx';
import type { MedioDePago } from '../../logica.ts';

// Lo que completa una compra anotada: qué entró al almacén y cómo se pagó. Son tres operaciones separadas (cada una con su
// herramienta): si una falla, las anteriores quedan y la ficha dice qué falta. Lógica pura.

export type EstadoDeLaCompra = {
  /** `no_aplica`: la empresa no tiene Inventario. `sin_acceso`: lo tiene y esta persona no entra. */
  almacen: 'completo' | 'falta' | 'sin_acceso' | 'no_aplica';
  pago: 'pagado' | 'por_pagar' | 'falta';
};

/** Una nota de crédito no trae mercadería ni se paga; una venta o un comprobante anulado, tampoco. */
export const admiteEnlaces = (c: Pick<ComprobanteDto, 'sentido' | 'estado' | 'tipo'>): boolean => c.sentido === 'compra' && c.estado === 'vigente' && c.tipo !== '07';

export function estadoDeLaCompra(e: { entradas: readonly unknown[] | null; inventario: 'si' | 'sin_acceso' | 'no_aplica'; pago: PagoDeCompraDto | null }): EstadoDeLaCompra {
  const almacen = e.inventario === 'si' ? ((e.entradas?.length ?? 0) > 0 ? 'completo' : 'falta') : e.inventario;
  return { almacen, pago: e.pago === null ? 'falta' : e.pago.saldoCentimos > 0 ? 'por_pagar' : 'pagado' };
}

/** De dónde se lleva esta compra: aquí, o en la orden de compra con que se recibió (allá ya se propusieron su entrada y su deuda). */
export type LugarDeLaCompra = { clase: 'aqui' } | { clase: 'orden'; factura: FacturaDto } | { clase: 'compras' };
export function lugarDeLaCompra(c: Pick<ComprobanteDto, 'origenTipo'>, factura: FacturaDto | null | undefined): LugarDeLaCompra {
  if (c.origenTipo !== ORIGEN_FACTURA_DE_PROVEEDOR) return { clase: 'aqui' };
  if (!factura) return { clase: 'compras' };
  return factura.ordenId ? { clase: 'orden', factura } : { clase: 'aqui' };
}

export const nombreDeLaCompra = (c: Pick<ComprobanteDto, 'tipo' | 'serie' | 'numero' | 'contactoNombre'>): string =>
  `${NOMBRES_DE_COMPROBANTE[c.tipo]} ${c.serie}-${c.numero}${c.contactoNombre ? ` de ${c.contactoNombre}` : ''}`;

export const textoDeEntrada = (m: Pick<MovimientoDeInsumoDto, 'nombre' | 'cantidadMilesimas' | 'unidad' | 'costoUnitarioMilesimas'>, cantidad: (m: number, u: string) => string): string =>
  `${m.nombre}: ${cantidad(m.cantidadMilesimas, m.unidad)}${m.costoUnitarioMilesimas === null ? ' (sin costo)' : ` a S/ ${(m.costoUnitarioMilesimas / 1000).toFixed(3)} c/u`}`;

/** El pago no cuadra con el comprobante (se corrigió uno de los dos): se dice, no se cambia solo. */
export function diferenciaDelPago(c: Pick<ComprobanteDto, 'moneda' | 'totalCentimos' | 'tipoCambioMilesimas'>, pago: PagoDeCompraDto | null): string | null {
  const total = totalEnSoles(c);
  if (!pago || total === null || pago.montoCentimos === total) return null;
  return `El comprobante suma ${formatearSoles(total)} y el pago está por ${formatearSoles(pago.montoCentimos)}: revisa cuál es el correcto.`;
}

// ---- ¿Qué entró al almacén? ----

export type FilaDeEntrada = { id: number; articulo: Opcion | null; unidad: string; cantidad: number | null; importe: Centimos | null };
export type ErroresDeEntrada = Partial<Record<'articulo' | 'cantidad', string>>;

export const filaDeEntradaVacia = (id: number): FilaDeEntrada => ({ id, articulo: null, unidad: '', cantidad: null, importe: null });
const vacia = (f: FilaDeEntrada) => f.articulo === null && f.cantidad === null && f.importe === null;

/** La primera fila siempre cuenta: guardar sin nada escrito debe señalar qué falta. */
const filasUtiles = (filas: readonly FilaDeEntrada[]) => filas.filter((f, i) => i === 0 || !vacia(f));

export function erroresDeEntrada(filas: readonly FilaDeEntrada[]): Map<number, ErroresDeEntrada> {
  const errores = new Map<number, ErroresDeEntrada>();
  for (const f of filasUtiles(filas)) {
    const e: ErroresDeEntrada = { ...(!f.articulo && { articulo: 'Elige qué entró.' }), ...((f.cantidad ?? 0) <= 0 && { cantidad: 'Escribe cuánto entró.' }) };
    if (Object.keys(e).length > 0) errores.set(f.id, e);
  }
  return errores;
}

/** Cada fila con lo que costó y su costo por unidad, repartiendo el total del comprobante. */
export function costosDeEntrada(filas: readonly FilaDeEntrada[], totalCentimos: number | null): Array<{ id: number; importe: number | null; costo: number | null }> {
  const utiles = filasUtiles(filas);
  const importes = repartirTotal(totalCentimos, utiles.map((f) => f.importe));
  return utiles.map((f, i) => ({ id: f.id, importe: importes[i] ?? null, costo: costoUnitarioDe(importes[i] ?? null, f.cantidad) }));
}

/** Lo que conviene mirar antes de guardar: sin costo no hay margen, y un importe mayor que el comprobante está mal. */
export function avisoDeCostos(filas: readonly FilaDeEntrada[], totalCentimos: number | null): string | null {
  const costos = costosDeEntrada(filas, totalCentimos);
  const suma = costos.reduce((s, c) => s + (c.importe ?? 0), 0);
  if (totalCentimos !== null && suma > totalCentimos) return `Los importes suman ${formatearSoles(suma)} y el comprobante es de ${formatearSoles(totalCentimos)}.`;
  if (totalCentimos === null) return 'El comprobante no tiene tipo de cambio: sin él, lo que entra queda sin costo si no escribes su importe en soles.';
  if (costos.length > 1 && costos.some((c) => c.importe === null)) return 'Escribe cuánto costó cada cosa: lo que quede sin importe entra sin costo.';
  return null;
}

export function argumentosDeEntrada(c: ComprobanteDto, filas: readonly FilaDeEntrada[]): EntradaDe<'existencias_recibir'> {
  const costos = new Map(costosDeEntrada(filas, totalEnSoles(c)).map((x) => [x.id, x.costo]));
  return {
    origenTipo: ORIGEN_COMPROBANTE,
    origenId: c.primeroId,
    motivo: `Compra con ${nombreDeLaCompra(c)}`.slice(0, 300),
    lineas: filasUtiles(filas).map((f) => {
      const costo = costos.get(f.id) ?? null;
      return { articuloId: (f.articulo as Opcion).id, cantidadMilesimas: f.cantidad as number, ...(costo !== null && { costoUnitarioMilesimas: costo }) };
    }),
  };
}

// ---- ¿Cómo se pagó? ----

export type FormularioDePago = {
  forma: 'contado' | 'credito';
  monto: Centimos | null;
  fecha: string;
  medioDePago: MedioDePago;
  cuentaId: string;
  categoriaId: string;
  venceEn: string;
  /** Una deuda siempre es con alguien: si la boleta no lleva proveedor, se pide aquí. */
  proveedor: Opcion | null;
};
export type ErroresDePago = Partial<Record<'monto' | 'fecha' | 'venceEn' | 'proveedor', string>>;

export function formularioDePago(c: ComprobanteDto, hoy: string): FormularioDePago {
  return {
    forma: c.fechaVencimiento && c.fechaVencimiento > c.fechaEmision ? 'credito' : 'contado',
    monto: totalEnSoles(c) as Centimos | null,
    fecha: c.fechaEmision > hoy ? hoy : c.fechaEmision,
    medioDePago: 'efectivo',
    cuentaId: '',
    categoriaId: '',
    venceEn: c.fechaVencimiento ?? '',
    proveedor: c.contactoId ? { id: c.contactoId, nombre: c.contactoNombre ?? 'Proveedor' } : null,
  };
}

export function validarPago(f: FormularioDePago, c: Pick<ComprobanteDto, 'fechaEmision'>, hoy: string): ErroresDePago {
  const e: ErroresDePago = {};
  if (f.monto === null || f.monto <= 0) e.monto = 'Escribe el monto en soles.';
  if (f.forma === 'contado' && (!f.fecha || f.fecha > hoy)) e.fecha = 'Elige el día en que se pagó; no puede ser futuro.';
  if (f.forma === 'credito' && !f.proveedor) e.proveedor = 'Para dejarla por pagar, elige a quién se le debe.';
  if (f.forma === 'credito' && f.venceEn && f.venceEn < c.fechaEmision) e.venceEn = 'El vencimiento no puede ser anterior a la compra.';
  return e;
}

export const argumentosDeEgreso = (c: ComprobanteDto, f: FormularioDePago): EntradaDe<'movimiento_registrar'> => ({
  tipo: 'egreso',
  montoCentimos: f.monto as number,
  fecha: f.fecha,
  medioDePago: f.medioDePago,
  ...(f.cuentaId && { cuentaId: f.cuentaId }),
  ...(f.categoriaId && { categoriaId: f.categoriaId }),
  ...(f.proveedor && { contactoId: f.proveedor.id }),
  descripcion: nombreDeLaCompra(c).slice(0, 500),
  origenRef: referenciaDeComprobante(c.primeroId),
});

export const argumentosDeDeuda = (c: ComprobanteDto, f: FormularioDePago): EntradaDe<'deuda_crear'> => ({
  tipo: 'por_pagar',
  contactoId: (f.proveedor as Opcion).id,
  concepto: nombreDeLaCompra(c).slice(0, 200),
  totalCentimos: f.monto as number,
  fecha: c.fechaEmision,
  ...(f.venceEn && { venceEn: f.venceEn }),
  origenTipo: ORIGEN_COMPROBANTE,
  origenId: c.primeroId,
});

/** Desde S/ 2,000 (o US$ 500) la compra debe pagarse por banco. Se mira el total del comprobante: partir el pago no lo evita. */
export const avisoDeEfectivo = (c: Pick<ComprobanteDto, 'moneda' | 'totalCentimos'>, f: Pick<FormularioDePago, 'forma' | 'medioDePago'>): string | null =>
  f.forma === 'contado' && f.medioDePago === 'efectivo' && debeIrPorBanco(c.totalCentimos, c.moneda)
    ? 'Desde S/ 2,000 (o US$ 500) una compra se paga por banco, tarjeta o similar, aunque sea en partes: en efectivo se pierden el gasto y el crédito fiscal.'
    : null;
