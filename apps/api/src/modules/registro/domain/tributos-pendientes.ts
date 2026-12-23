import {
  faltaParaElVencimiento, formatearSoles, hayCronograma, sumarDias, textoDelPlazo, topeDe300Uit, urgenciaDeFecha, vencimientoDelMes,
  type Acumulado, type Completitud, type Regimen, type ResumenDeBoletas, type TarjetaDePendiente, type Tope,
} from '@capaz/shared';
import { codigoDeDeuda, codigoDeMovimiento } from './codigos.js';

// Los avisos de tributos de «Mi día»: puro. Cada tarjeta lleva a donde se resuelve; ninguna declara ni paga.

/** Desde cuántos días antes se avisa de la declaración. */
export const DIAS_DE_AVISO_DE_DECLARACION = 7;
/** Desde qué parte de un tope se avisa. */
export const PORCENTAJE_DE_AVISO = 80;
/** Cuántos días se recuerda un pago en efectivo que debió ir por banco: después ya no hay nada que hacer. */
export const DIAS_DE_AVISO_DE_EFECTIVO = 30;
/** Sin cronograma cargado, el mes anterior se da por abierto hasta este día: los vencimientos caen entre el 15 y el 26. */
const DIA_DE_CIERRE_SUPUESTO = 20;

export type PagoEnEfectivo = { id: string; anio: number; numero: number; fecha: string; montoCentimos: number; contactoNombre: string | null };
export type DeudaConDetraccion = { id: string; anio: number; numero: number; proveedorNombre: string; totalCentimos: number; venceEn: string | null };
export type ComprasPorVencer = { mesLimite: string; cantidad: number; igvCentimos: number };

export type EntradaDeAvisos = {
  hoy: string;
  ruc: string | null;
  regimen: Regimen;
  /** El mes que toca declarar ahora (el anterior) y el que está en curso. */
  anterior: Completitud;
  actual: Completitud;
  acumulado: Pick<Acumulado, 'topeDeIngresos' | 'topeDeCompras' | 'tope300Uit' | 'mesesSinVentas'>;
  /** `null` si en el régimen el gasto no cambia la renta. */
  boletas: Pick<ResumenDeBoletas, 'sustentan' | 'topeCentimos' | 'usadoPorcentaje'> | null;
  comprasPorVencer: readonly ComprasPorVencer[];
  pagosEnEfectivo: readonly PagoEnEfectivo[];
  detracciones: readonly DeudaConDetraccion[];
};

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const nombreDe = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1] ?? mes;
const diaCorto = (dia: string) => dia.split('-').reverse().join('/');
export const mesAnterior = (mes: string): string => sumarDias(`${mes}-01`, -1).slice(0, 7);

type Datos = Pick<TarjetaDePendiente, 'titulo' | 'detalle'> & Partial<Pick<TarjetaDePendiente, 'urgencia' | 'fecha' | 'montoCentimos' | 'entidad'>>;
const tarjeta = (clave: string, destino: string, d: Datos): TarjetaDePendiente => ({
  clave: `tributo:${clave}`, grupo: 'tributo', urgencia: 'info', fecha: null, montoCentimos: null, cliente: null, acciones: [], mensaje: null, cobro: null,
  entidad: { tipo: 'tributo', id: destino, codigo: 'Tributos' }, ...d,
});

function avisosDeVencimiento(e: EntradaDeAvisos, mes: string): TarjetaDePendiente[] {
  const v = vencimientoDelMes(mes, e.ruc);
  if (!v || e.hoy > v.declaracion || e.hoy < sumarDias(v.declaracion, -DIAS_DE_AVISO_DE_DECLARACION)) return [];
  const cuota = e.regimen === 'nrus';
  // Mientras no pase el SIRE, lo próximo es el SIRE: la tarjeta se ordena por ese día.
  const proximo = !cuota && e.hoy <= v.registros ? v.registros : v.declaracion;
  const sire = cuota ? '' : ` El SIRE (registros de ventas y compras) ${textoDelPlazo(v.registros, e.hoy)}: ${diaCorto(v.registros)}.`;
  return [tarjeta(`vence:${mes}`, `mes:${mes}`, {
    titulo: `${cuota ? 'Tu cuota del Nuevo RUS' : 'Tu declaración'} de ${nombreDe(mes)} ${textoDelPlazo(v.declaracion, e.hoy)}`,
    detalle: `Hasta el ${diaCorto(v.declaracion)}.${sire}`,
    urgencia: urgenciaDeFecha(proximo, e.hoy), fecha: proximo,
  })];
}

/** Sin el cronograma del año o sin RUC no se puede avisar a tiempo: se dice, no se calla. */
function avisosDeLoQueFalta(e: EntradaDeAvisos, mes: string, anterior: string): TarjetaDePendiente[] {
  const sinAnio = [...new Set([anterior, mes].map((m) => Number(m.slice(0, 4))))].filter((a) => !hayCronograma(a));
  return [
    ...sinAnio.map((a) => tarjeta(`cronograma:${a}`, `mes:${mes}`, { titulo: `Falta cargar el cronograma ${a} de SUNAT`, detalle: 'Sin él no podemos avisarte cuándo vence tu declaración. Míralo en la página de SUNAT y avisa a Capaz para que lo cargue.' })),
    ...(hayCronograma(Number(anterior.slice(0, 4))) && !vencimientoDelMes(anterior, e.ruc) ? [tarjeta('ruc', 'empresa', { titulo: 'Falta el RUC de tu empresa', detalle: faltaParaElVencimiento(anterior, e.ruc) ?? '' })] : []),
  ];
}

/** Las ventas que faltan anotar: del mes que se está por declarar y, si hay pedidos confirmados sin comprobante, del que corre. */
function avisosDeVentas(e: EntradaDeAvisos, mes: string, anterior: string): TarjetaDePendiente[] {
  const v = vencimientoDelMes(anterior, e.ruc);
  const abierto = v ? e.hoy <= v.declaracion : Number(e.hoy.slice(8)) <= DIA_DE_CIERRE_SUPUESTO;
  const deMes = (m: string, c: Completitud, cierre: string | null): TarjetaDePendiente[] => {
    const n = c.pedidosSinComprobante ?? 0;
    const cuando = cierre ? { urgencia: urgenciaDeFecha(cierre, e.hoy), fecha: cierre } : {};
    if (n > 0) return [tarjeta(`ventas:${m}`, `ventas:${m}`, { titulo: `${n === 1 ? 'Falta 1 pedido' : `Faltan ${n} pedidos`} de ${nombreDe(m)} sin comprobante`, detalle: 'Mientras falten, no se puede estimar cuánto toca pagar. Anota su factura o boleta.', montoCentimos: c.sinComprobanteCentimos, ...cuando })];
    return cierre !== null && c.ventasAnotadas === 0 ? [tarjeta(`ventas:${m}`, `ventas:${m}`, { titulo: `No hay ventas anotadas en ${nombreDe(m)}`, detalle: 'Si vendiste, anota tus facturas y boletas antes de declarar.', ...cuando })] : [];
  };
  return [...(abierto ? deMes(anterior, e.anterior, v?.declaracion ?? `${mes}-${DIA_DE_CIERRE_SUPUESTO}`) : []), ...deMes(mes, e.actual, null)];
}

const usado = (t: Tope) => `Llevas ${formatearSoles(t.topeCentimos - t.quedaCentimos)} de ${formatearSoles(t.topeCentimos)}`;

function avisosDeTopes(e: EntradaDeAvisos): TarjetaDePendiente[] {
  const { topeDeIngresos: ventas, topeDeCompras: compras, tope300Uit: uit, mesesSinVentas } = e.acumulado;
  const mes = e.hoy.slice(0, 7);
  const minimo = mesesSinVentas.length > 0 ? ' Puede ser más: hay meses sin ventas anotadas.' : '';
  const cerca = (t: Tope | null): t is Tope => t !== null && t.usadoPorcentaje >= PORCENTAJE_DE_AVISO;
  const paso = (t: Tope) => t.quedaCentimos < 0;
  const salida: TarjetaDePendiente[] = [];
  if (cerca(ventas)) salida.push(tarjeta('tope-ventas', `mes:${mes}`, { titulo: paso(ventas) ? 'Pasaste el tope de ventas de tu régimen' : `Llevas ${ventas.usadoPorcentaje} % del tope de tu régimen`, detalle: `${usado(ventas)} en ventas del año (estimado).${minimo} Háblalo con tu contador antes de cambiar de régimen.` }));
  if (cerca(compras)) salida.push(tarjeta('tope-compras', `mes:${mes}`, { titulo: paso(compras) ? 'Pasaste el tope de compras de tu régimen' : `Llevas ${compras.usadoPorcentaje} % del tope de compras de tu régimen`, detalle: `${usado(compras)} en compras del año (estimado). Háblalo con tu contador.` }));
  if (cerca(uit)) {
    const tope = formatearSoles(topeDe300Uit(Number(e.hoy.slice(0, 4))));
    salida.push(tarjeta('300uit', `mes:${mes}`, paso(uit)
      ? { titulo: 'Pasaste 300 UIT: tu renta ya no es 1 %', detalle: `Tus ventas del año pasaron ${tope} (estimado). Ahora es el mayor entre tu coeficiente y 1.5 %: confírmalo con tu contador.` }
      : { titulo: `Llevas ${uit.usadoPorcentaje} % de las 300 UIT`, detalle: `${usado(uit)} (estimado).${minimo} Al pasarlo, tu renta deja de ser 1 %.` }));
  }
  const b = e.boletas;
  if (b && (b.usadoPorcentaje ?? 0) >= PORCENTAJE_DE_AVISO) salida.push(tarjeta('boletas', `mes:${mes}`, { titulo: `Boletas de compra: usaste ${b.usadoPorcentaje} % del tope del 6 %`, detalle: `Llevas ${formatearSoles(b.sustentan.totalCentimos)} y el tope de hoy es ${formatearSoles(b.topeCentimos)} (estimado). Lo que lo pase no sirve como gasto: pide factura.` }));
  return salida;
}

const avisosDeCompras = (e: EntradaDeAvisos): TarjetaDePendiente[] => e.comprasPorVencer.filter((c) => c.cantidad > 0).map((c) =>
  tarjeta(`credito:${c.mesLimite}`, `compras:${c.mesLimite}`, {
    titulo: `${c.cantidad === 1 ? 'A 1 factura de compra se le vence' : `A ${c.cantidad} facturas de compra se les vence`} el plazo de crédito fiscal`,
    detalle: `Están en Compras y no en Comprobantes. Si no entraron en la declaración de su mes, anótalas para declararlas a más tardar en ${nombreDe(c.mesLimite)} de ${c.mesLimite.slice(0, 4)}.`,
    montoCentimos: c.igvCentimos,
  }));

const avisosDePagos = (e: EntradaDeAvisos): TarjetaDePendiente[] => [
  ...e.pagosEnEfectivo.map((p) => tarjeta(`efectivo:${p.id}`, '', {
    titulo: `Pago de ${formatearSoles(p.montoCentimos)} anotado en efectivo`,
    detalle: `${p.contactoNombre ? `A ${p.contactoNombre}, el` : 'El'} ${diaCorto(p.fecha)}. Desde S/ 2,000 una compra se paga por banco: en efectivo se pierden el gasto y el crédito fiscal. Si fue por banco, corrige cómo se pagó.`,
    fecha: p.fecha, montoCentimos: p.montoCentimos, entidad: { tipo: 'movimiento', id: p.id, codigo: codigoDeMovimiento(p.anio, p.numero) },
  })),
  ...e.detracciones.map((d) => tarjeta(`detraccion:${d.id}`, '', {
    titulo: `Deposita la detracción antes de pagar a ${d.proveedorNombre}`,
    detalle: `Su ficha dice que está sujeto a detracción y la compra pasa de S/ 700 (${formatearSoles(d.totalCentimos)}). La tasa la confirma tu contador.`,
    fecha: d.venceEn, montoCentimos: null, urgencia: d.venceEn ? urgenciaDeFecha(d.venceEn, e.hoy) : 'info',
    entidad: { tipo: 'deuda', id: d.id, codigo: codigoDeDeuda('por_pagar', d.anio, d.numero) },
  })),
];

export function tarjetasDeTributos(e: EntradaDeAvisos): TarjetaDePendiente[] {
  const mes = e.hoy.slice(0, 7);
  const anterior = mesAnterior(mes);
  return [...avisosDeVencimiento(e, anterior), ...avisosDeLoQueFalta(e, mes, anterior), ...avisosDeVentas(e, mes, anterior), ...avisosDeTopes(e), ...avisosDeCompras(e), ...avisosDePagos(e)];
}
