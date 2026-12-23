import { TASAS_DE_PAGO_A_CUENTA, type Regimen } from '../contratos/fiscal.js';
import type { PedidoDeListaDto } from '../contratos/ordenes.js';
import type { ComprobanteDto } from '../contratos/registro-comprobantes.js';
import { formatearSoles } from '../dinero.js';
import type { Liquidacion } from './liquidacion.js';
import { TASA_RMT_SOBRE_300_UIT_MILESIMAS, topeDeCompras, topeDeIngresos, UIT_DEL_CAMBIO_DE_TASA_RMT, uitDe } from './parametros.js';
import { mesesDelAnio, rangoDelMes, registroDeVentas, type FilaDeRegistro } from './registros.js';

// Qué tan completo está el dato y cuánto se lleva en el año. La misma cuenta la usan la pantalla, las herramientas y los avisos.
// Regla: si faltan ventas por anotar no se da una cifra por pagar, se dice qué falta.

export const SELLO_DE_ESTIMADO = 'Estimado: es para conversarlo con tu contador. La cifra oficial es la del formulario de SUNAT.';

/** Lo que se necesita de una venta (un pedido confirmado) para saber si ya se facturó. */
export type PedidoDelPeriodo = Pick<PedidoDeListaDto, 'id' | 'codigo' | 'clienteNombre' | 'fecha' | 'totalCentimos' | 'igvCentimos'>;

/** Los pedidos sin ningún comprobante de venta vigente que salga de ellos. */
export function pedidosSinComprobante<P extends Pick<PedidoDelPeriodo, 'id'>>(pedidos: readonly P[], comprobantes: readonly ComprobanteDto[]): P[] {
  const conComprobante = new Set(comprobantes.filter((c) => c.estado === 'vigente' && c.sentido === 'venta' && c.origenTipo === 'pedido').map((c) => c.origenId));
  return pedidos.filter((p) => !conComprobante.has(p.id));
}

export type Completitud = {
  completo: boolean;
  /** Comprobantes de venta que entran en el mes. */
  ventasAnotadas: number;
  comprasAnotadas: number;
  /** `null`: no se pudieron ver los pedidos (sin módulo o sin acceso). */
  pedidosSinComprobante: number | null;
  sinComprobanteCentimos: number;
  /** Qué falta, en palabras. Vacío si está completo. */
  falta: string[];
};

/** ¿Alcanzan las ventas anotadas para dar una cifra? Sin ventas, con pedidos sin facturar o con ventas sin tipo de cambio, no. */
export function completitudDelMes(e: { ventas: readonly FilaDeRegistro[]; compras: readonly FilaDeRegistro[]; comprobantes: readonly ComprobanteDto[]; pedidos: readonly PedidoDelPeriodo[] | null }): Completitud {
  const vivas = e.ventas.filter((f) => !f.anulado);
  const sin = e.pedidos === null ? [] : pedidosSinComprobante(e.pedidos, e.comprobantes).filter((p) => p.totalCentimos > 0);
  const total = sin.reduce((s, p) => s + p.totalCentimos, 0);
  const sinCambio = vivas.filter((f) => !f.suma).length;
  const falta = [
    ...(vivas.length === 0 ? ['No hay ninguna venta anotada en el mes.'] : []),
    ...(sin.length > 0 ? [`${sin.length} ${sin.length === 1 ? 'pedido del mes no tiene' : 'pedidos del mes no tienen'} comprobante anotado (${formatearSoles(total)}).`] : []),
    ...(sinCambio > 0 ? [`${sinCambio} ${sinCambio === 1 ? 'venta está' : 'ventas están'} en otra moneda sin tipo de cambio.`] : []),
  ];
  return { completo: falta.length === 0, ventasAnotadas: vivas.length, comprasAnotadas: e.compras.filter((f) => !f.anulado).length, pedidosSinComprobante: e.pedidos === null ? null : sin.length, sinComprobanteCentimos: total, falta };
}

/** Ingresos netos de unas ventas: base más lo no gravado, con las notas de crédito restando. */
export const ingresosDe = (ventas: readonly FilaDeRegistro[]): number => ventas.filter((f) => f.suma).reduce((s, f) => s + f.baseCentimos + f.noGravadoCentimos, 0);

/** Lo vendido de enero al mes indicado, incluido. */
export const ingresosHastaElMes = (comprobantes: readonly ComprobanteDto[], mes: string): number =>
  mesesDelAnio(Number(mes.slice(0, 4))).filter((m) => m <= mes).reduce((s, m) => s + ingresosDe(registroDeVentas(comprobantes, rangoDelMes(m))), 0);

export const topeDe300Uit = (anio: number): number => UIT_DEL_CAMBIO_DE_TASA_RMT * uitDe(anio).centimos;

/**
 * La tasa del pago a cuenta que toca por régimen. En el MYPE Tributario es 1 % hasta 300 UIT de ingresos en el año; desde el mes
 * en que las pasa es el mayor entre su coeficiente (que Capaz no conoce) y 1.5 %: aquí sale el 1.5 % y se pide confirmarlo.
 */
export function tasaDelRegimen(regimen: Regimen, acumulado: { ingresosCentimos: number; anio: number } | null): number | null {
  if (regimen === 'rmt' && acumulado && acumulado.ingresosCentimos > topeDe300Uit(acumulado.anio)) return TASA_RMT_SOBRE_300_UIT_MILESIMAS;
  return TASAS_DE_PAGO_A_CUENTA[regimen];
}

/** Lo que hay que confirmar de la renta: nadie guardó el régimen, la tasa es de referencia o se pasaron las 300 UIT. */
export function avisosDeLaTasa(l: Pick<Liquidacion, 'regimen' | 'tasaDeRentaMilesimas'>, politica: { tasaDeRentaMilesimas: number | null; personalizada: boolean }, acumulado: { ingresosCentimos: number; anio: number }): string[] {
  const paso300 = l.regimen === 'rmt' && acumulado.ingresosCentimos > topeDe300Uit(acumulado.anio);
  return [
    ...(politica.personalizada ? [] : ['Por confirmar con tu contador: nadie guardó el régimen de la empresa y se usa el de partida (Ajustes › Comprobantes).']),
    ...(politica.tasaDeRentaMilesimas === null && l.tasaDeRentaMilesimas !== null ? [`Por confirmar con tu contador: el ${l.tasaDeRentaMilesimas / 1000} % de renta es el de referencia del régimen.`] : []),
    ...(paso300 ? [`Los ingresos del año ya pasaron 300 UIT (${formatearSoles(topeDe300Uit(acumulado.anio))}): la renta ya no es 1 %, es el mayor entre tu coeficiente y 1.5 %.`] : []),
    ...(paso300 && (l.tasaDeRentaMilesimas ?? 0) < TASA_RMT_SOBRE_300_UIT_MILESIMAS ? ['La tasa que está guardada es menor que 1.5 %: revísala.'] : []),
  ];
}

// ---- El año contra los topes del régimen ----

export type MesDelAnio = { mes: string; ventasAnotadas: number; ingresosCentimos: number; comprasCentimos: number };
export type Tope = { topeCentimos: number; usadoPorcentaje: number; quedaCentimos: number };
export type Acumulado = {
  meses: MesDelAnio[];
  ingresosCentimos: number;
  comprasCentimos: number;
  /** `null`: el régimen no tiene tope. */
  topeDeIngresos: Tope | null;
  topeDeCompras: Tope | null;
  /** Solo en el MYPE Tributario: cuánto se lleva de las 300 UIT. */
  tope300Uit: Tope | null;
  /** Los meses transcurridos sin ninguna venta anotada: con uno solo, lo sumado es un mínimo. */
  mesesSinVentas: string[];
};

const contraTope = (usado: number, tope: number | null): Tope | null =>
  tope === null ? null : { topeCentimos: tope, usadoPorcentaje: Math.max(0, Math.floor((usado * 100) / tope)), quedaCentimos: tope - usado };

/** `hasta`: el último mes que ya corrió (`AAAA-MM`); los siguientes no cuentan como faltantes. */
export function acumularAnio(e: { anio: number; hasta: string; regimen: Regimen; ventasDe: (mes: string) => readonly FilaDeRegistro[]; comprasDe: (mes: string) => readonly FilaDeRegistro[] }): Acumulado {
  const meses = mesesDelAnio(e.anio).filter((m) => m <= e.hasta).map((mes): MesDelAnio => {
    const ventas = e.ventasDe(mes);
    return { mes, ventasAnotadas: ventas.filter((f) => !f.anulado).length, ingresosCentimos: ingresosDe(ventas), comprasCentimos: ingresosDe(e.comprasDe(mes)) };
  });
  const ingresosCentimos = meses.reduce((s, m) => s + m.ingresosCentimos, 0);
  const comprasCentimos = meses.reduce((s, m) => s + m.comprasCentimos, 0);
  return {
    meses,
    ingresosCentimos,
    comprasCentimos,
    topeDeIngresos: contraTope(ingresosCentimos, topeDeIngresos(e.regimen, e.anio)),
    topeDeCompras: contraTope(comprasCentimos, topeDeCompras(e.regimen)),
    tope300Uit: e.regimen === 'rmt' ? contraTope(ingresosCentimos, topeDe300Uit(e.anio)) : null,
    mesesSinVentas: meses.filter((m) => m.ventasAnotadas === 0).map((m) => m.mes),
  };
}

/** «falta cargar…» de los números del año que todavía no se publicaron o no se cargaron. */
export const avisoDeUit = (anio: number): string[] => {
  const uit = uitDe(anio);
  return uit.delAnio ? [] : [`La UIT de ${anio} no está cargada: se usó la de ${uit.anio} (${formatearSoles(uit.centimos)}).`];
};
