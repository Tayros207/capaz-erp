import { tipoDeClase, type ClaseDeConcepto, type EstadoDeAdelanto, type EstadoDePagoAlPersonal, type SituacionDeAdelanto, type TipoDeConcepto } from '@capaz/shared';

// Reglas puras de los pagos al personal: código, sumas, propuesta de descuentos y estados. Sin base ni framework.

/** Clave del correlativo (`core.contadores`), por año. `PAG-` ya es de los pagos a proveedores. */
export const CLAVE_DE_PAGO_AL_PERSONAL = 'personal.pago';

/** `PP-2026-0001`: cuatro cifras (un número mayor conserva todas las suyas). */
export function codigoDePagoAlPersonal(anio: number, numero: number): string {
  if (!Number.isInteger(anio) || anio < 2000 || anio > 9999) throw new RangeError(`Año de correlativo inválido: ${anio}.`);
  if (!Number.isInteger(numero) || numero < 1) throw new RangeError(`Número de correlativo inválido: ${numero}.`);
  return `PP-${anio}-${String(numero).padStart(4, '0')}`;
}

export type Comprobacion = { ok: true } | { ok: false; motivo: string };
const no = (motivo: string): Comprobacion => ({ ok: false, motivo });

export type LineaDePago = { clase: ClaseDeConcepto; montoCentimos: number; descripcion: string | null; adelantoId: string | null };
export type LineaConTipo = LineaDePago & { tipo: TipoDeConcepto; orden: number };
export type TotalesDelPago = { extrasCentimos: number; descuentosCentimos: number; aPagarCentimos: number };

/** Las líneas con su tipo y su orden: primero los extras, luego los descuentos, cada grupo en el orden en que llegó. */
export function ordenarLineas(lineas: readonly LineaDePago[]): LineaConTipo[] {
  const conTipo = lineas.map((l) => ({ ...l, tipo: tipoDeClase(l.clase) }));
  return [...conTipo.filter((l) => l.tipo === 'extra'), ...conTipo.filter((l) => l.tipo === 'descuento')].map((l, orden) => ({ ...l, orden }));
}

/** Lo que le toca, más extras, menos descuentos. */
export function totalesDelPago(baseCentimos: number, lineas: readonly Pick<LineaDePago, 'clase' | 'montoCentimos'>[]): TotalesDelPago {
  let extrasCentimos = 0;
  let descuentosCentimos = 0;
  for (const l of lineas) {
    if (tipoDeClase(l.clase) === 'extra') extrasCentimos += l.montoCentimos;
    else descuentosCentimos += l.montoCentimos;
  }
  return { extrasCentimos, descuentosCentimos, aPagarCentimos: baseCentimos + extrasCentimos - descuentosCentimos };
}

/** Un pago no puede quedar en negativo ni descontar dos veces el mismo adelanto. */
export function comprobarLineas(baseCentimos: number, lineas: readonly LineaDePago[]): Comprobacion {
  const adelantos = lineas.flatMap((l) => (l.adelantoId ? [l.adelantoId] : []));
  if (new Set(adelantos).size !== adelantos.length) return no('El mismo adelanto aparece dos veces en el pago.');
  if (totalesDelPago(baseCentimos, lineas).aPagarCentimos < 0) return no('Los descuentos superan lo que le toca: el pago no puede quedar en negativo.');
  return { ok: true };
}

export type AdelantoPorDescontar = { id: string; fecha: string; saldoCentimos: number; cuotaCentimos: number | null; pausado?: boolean };
export type DescuentoPropuesto = AdelantoPorDescontar & { montoCentimos: number };

/**
 * Qué descontar en este pago: del adelanto más antiguo al más nuevo, la cuota (o el saldo entero si no tiene), sin pasar
 * del saldo ni dejar el pago en negativo. Lo que no entra queda en 0 y se descuenta en el siguiente pago. Uno en pausa
 * sigue en la lista (se puede descontar a mano), pero no se propone.
 */
export function proponerDescuentos(disponibleCentimos: number, adelantos: readonly AdelantoPorDescontar[]): DescuentoPropuesto[] {
  let resto = Math.max(0, disponibleCentimos);
  const enOrden = [...adelantos].filter((a) => a.saldoCentimos > 0).sort((a, b) => (a.fecha === b.fecha ? a.id.localeCompare(b.id) : a.fecha.localeCompare(b.fecha)));
  return enOrden.map((a) => {
    const montoCentimos = a.pausado ? 0 : Math.min(a.saldoCentimos, a.cuotaCentimos ?? a.saldoCentimos, resto);
    resto -= montoCentimos;
    return { ...a, montoCentimos };
  });
}

export type DatosDeSaldo = { estado: EstadoDeAdelanto; montoCentimos: number; descontadoCentimos: number; saldado: boolean; anteriorSinConfirmar: boolean };

/** Lo que falta por descontar: nada si está anulado o saldado a mano. */
export const saldoDeAdelanto = (a: Pick<DatosDeSaldo, 'estado' | 'montoCentimos' | 'descontadoCentimos' | 'saldado'>): number =>
  a.estado === 'anulado' || a.saldado ? 0 : Math.max(0, a.montoCentimos - a.descontadoCentimos);

export function situacionDeAdelanto(a: DatosDeSaldo): SituacionDeAdelanto {
  if (a.estado === 'anulado') return 'anulado';
  if (a.saldado) return 'saldado';
  if (a.anteriorSinConfirmar) return 'por_confirmar';
  if (a.descontadoCentimos <= 0) return 'por_descontar';
  return a.descontadoCentimos >= a.montoCentimos ? 'descontado' : 'descontando';
}

/** ¿El servidor puede descontarlo en un pago? Nunca uno anterior sin confirmar. */
export const esDescontable = (a: DatosDeSaldo): boolean => a.estado === 'registrado' && !a.saldado && !a.anteriorSinConfirmar && a.montoCentimos > a.descontadoCentimos;

export function puedePagarse(estado: EstadoDePagoAlPersonal): Comprobacion {
  if (estado === 'pagado') return no('Ese pago ya está pagado.');
  return estado === 'anulado' ? no('Ese pago se descartó o se anuló: prepara otro.') : { ok: true };
}

export function puedeDescartarse(estado: EstadoDePagoAlPersonal): Comprobacion {
  if (estado === 'pagado') return no('Ese pago ya se pagó: para deshacerlo hay que anularlo, con su motivo.');
  return estado === 'anulado' ? no('Ese pago ya no está por pagar.') : { ok: true };
}

export function puedeAnularse(estado: EstadoDePagoAlPersonal): Comprobacion {
  if (estado === 'pendiente') return no('Ese pago todavía no se pagó: descártalo en vez de anularlo.');
  return estado === 'anulado' ? no('Ese pago ya está anulado.') : { ok: true };
}

/** La fecha de pago no puede ser futura (días `AAAA-MM-DD`). */
export const comprobarFechaDePago = (fecha: string, hoy: string): Comprobacion => (fecha > hoy ? no('La fecha de pago no puede ser futura.') : { ok: true });

/**
 * Descuento sugerido por faltas: las faltas del período por lo que el negocio dijo que descuenta por cada una, sin pasar
 * de lo que queda por entregar. `null` si no hay faltas, si el negocio no fijó ese monto o si ya no queda de dónde.
 * Es solo una sugerencia: la persona decide si la aplica.
 */
export function sugerirDescuentoPorFaltas(faltas: number, porFaltaCentimos: number | null, disponibleCentimos: number): { faltas: number; montoCentimos: number } | null {
  if (faltas <= 0 || porFaltaCentimos === null || porFaltaCentimos <= 0) return null;
  const montoCentimos = Math.min(faltas * porFaltaCentimos, Math.max(0, disponibleCentimos));
  return montoCentimos > 0 ? { faltas, montoCentimos } : null;
}
