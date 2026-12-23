import type { ClaveDeEscenario, EscenarioDto, LecturaDelMes } from '../contratos/registro-analisis-tributos.js';
import type { TributosEstimadosDto } from '../contratos/registro-tributos.js';
import { formatearSoles } from '../dinero.js';
import { textoDelPlazo } from './cronograma.js';
import type { Proyeccion } from './proyeccion.js';

// Lo que dicen los números, en palabras de todos los días. Cada lectura sale de una cifra ya calculada: ninguna calcula tributos.

export type EntradaDeLecturas = {
  estimacion: TributosEstimadosDto;
  hoy: string;
  escenarios: readonly EscenarioDto[];
  principal: ClaveDeEscenario | null;
  proyeccion: Proyeccion | null;
  /** Lo vendido en el mes, sin IGV, con y sin comprobante. */
  vendidoCentimos: number;
  /** IGV de compras con boleta o ticket, que no descuenta. */
  igvSinCreditoCentimos: number;
  saldoAFavorCentimos: number;
  saldoDelMesAnteriorCentimos: number | null;
};

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const mesEnPalabras = (mes: string): string => MESES[Number(mes.slice(5, 7)) - 1] ?? mes;
export const diaEnTexto = (dia: string): string => `${Number(dia.slice(8))} de ${mesEnPalabras(dia)}`;

const lectura = (clave: string, tono: LecturaDelMes['tono'], titulo: string, texto: string, destino: LecturaDelMes['destino'] = null): LecturaDelMes => ({ clave, tono, titulo, texto, destino });
const escenario = (e: EntradaDeLecturas, clave: ClaveDeEscenario) => e.escenarios.find((x) => x.clave === clave);
/** «Con lo anotado» o «Si facturas todo lo vendido (Proyección)»: de qué cifra se habla. */
const segun = (x: EscenarioDto) => (x.rotulo === 'Proyección' ? `Proyección «${x.nombre.toLowerCase()}»` : x.nombre);

function vencimiento({ estimacion: t, hoy }: EntradaDeLecturas): LecturaDelMes {
  if (!t.vencimiento) return lectura('vencimiento', 'aviso', 'No sabemos hasta cuándo se declara', t.sinVencimiento ?? '', t.sinVencimiento?.includes('RUC') ? 'empresa' : null);
  const { declaracion, registros } = t.vencimiento;
  const cerca = declaracion >= hoy;
  return lectura('vencimiento', cerca ? 'info' : 'aviso', `Lo de ${mesEnPalabras(t.mes)} ${textoDelPlazo(declaracion, hoy)}`, `Se declara y se paga hasta el ${diaEnTexto(declaracion)}. ${t.regimen === 'nrus' ? '' : `Los registros de ventas y compras (SIRE), hasta el ${diaEnTexto(registros)}.`}`.trim());
}

function queAnotar({ estimacion: t }: EntradaDeLecturas): LecturaDelMes[] {
  if (t.estado !== 'incompleto') return [];
  // Los pedidos por facturar tienen su propia lectura, con lo que suman.
  const falta = t.completitud.falta.filter((f) => !/^\d+ pedidos? del mes/.test(f));
  return falta.length === 0 ? [] : [lectura('anotar', 'aviso', 'Qué te toca anotar', falta.join(' '), 'ventas')];
}

/** Cuánto cambiaría lo que toca pagar al facturar los pedidos que faltan. */
function sinFacturar(e: EntradaDeLecturas): LecturaDelMes[] {
  const n = e.estimacion.completitud.pedidosSinComprobante ?? 0;
  const todo = escenario(e, 'facturando_todo')?.cifra;
  if (n === 0 || !todo) return [];
  return [lectura('sin-facturar', 'aviso', `Hay ${n} ${n === 1 ? 'pedido' : 'pedidos'} por ${formatearSoles(e.estimacion.completitud.sinComprobanteCentimos)} sin comprobante`, `Con esos comprobantes emitidos, el mes iría en ${formatearSoles(todo.totalAPagarCentimos)} (Proyección). Si no los cuentas ahora, ese dinero te faltará al declarar.`, 'ventas')];
}

function loQueMasPesa(e: EntradaDeLecturas): LecturaDelMes[] {
  const x = e.principal ? escenario(e, e.principal) : undefined;
  const c = x?.cifra;
  if (!x || !c) return [];
  if (c.totalAPagarCentimos === 0) return [lectura('peso', 'exito', 'No sale nada por pagar', `${segun(x)}: tus compras con factura cubren el IGV de tus ventas.`)];
  const esIgv = c.igvPorPagarCentimos >= c.pagoACuentaCentimos;
  const mayor = esIgv ? c.igvPorPagarCentimos : c.pagoACuentaCentimos;
  const deCada100 = c.ingresosNetosCentimos > 0 ? ` De cada S/ 100 vendidos (sin IGV), S/ ${Math.round((c.totalAPagarCentimos * 100) / c.ingresosNetosCentimos)} van a estos pagos.` : '';
  return [lectura('peso', 'info', `Lo que más pesa es ${esIgv ? 'el IGV' : 'la renta'}`, `${segun(x)}: ${formatearSoles(mayor)} de ${formatearSoles(c.totalAPagarCentimos)} (${Math.round((mayor * 100) / c.totalAPagarCentimos)} %).${deCada100}`)];
}

function compras(e: EntradaDeLecturas): LecturaDelMes[] {
  const c = (escenario(e, 'anotado') ?? undefined)?.cifra ?? escenario(e, 'facturando_todo')?.cifra;
  if (!c) return [];
  const conBoleta = e.igvSinCreditoCentimos > 0 ? ` Otros ${formatearSoles(e.igvSinCreditoCentimos)} de IGV están en boletas o tickets y no se descuentan: pide factura con tu RUC.` : '';
  if (c.igvDeComprasCentimos <= 0) return [lectura('compras', 'aviso', 'Ninguna compra te descuenta IGV todavía', `Si compraste con factura, anótala: su IGV se resta de lo que pagas.${conBoleta}`, 'compras')];
  const parte = c.igvDeVentasCentimos > 0 ? ` Cubre el ${Math.floor((c.igvDeComprasCentimos * 100) / c.igvDeVentasCentimos)} % del IGV de tus ventas.` : '';
  const aFavor = c.saldoAFavorSiguienteCentimos > 0 ? ` Te quedarían ${formatearSoles(c.saldoAFavorSiguienteCentimos)} a favor para el mes siguiente.` : '';
  return [lectura('compras', 'exito', `Tus compras te descuentan ${formatearSoles(c.igvDeComprasCentimos)} de IGV`, `Son las que tienen factura, nota o recibo de servicios.${parte}${aFavor}${conBoleta}`)];
}

/** El ritmo del mes contra la venta diaria de los meses anteriores. Con pocos días no se compara. */
function ritmo({ proyeccion: p, vendidoCentimos }: EntradaDeLecturas): LecturaDelMes[] {
  if (!p || p.ventaDiariaAnteriorCentimos === null || p.ventaDiariaAnteriorCentimos <= 0 || p.transcurridos < 7) return [];
  const cambio = Math.round((vendidoCentimos * 100) / (p.transcurridos * p.ventaDiariaAnteriorCentimos)) - 100;
  const contra = p.mesesDeVentas.map(mesEnPalabras).join(', ');
  if (Math.abs(cambio) < 5) return [lectura('ritmo', 'info', 'Vas al mismo ritmo de siempre', `Tu venta diaria es parecida a la de ${contra}.`)];
  return [lectura('ritmo', 'info', `Vendes ${Math.abs(cambio)} % ${cambio > 0 ? 'más' : 'menos'} por día que antes`, `Comparado con lo registrado en ${contra}.${cambio > 0 ? ' Si en esos meses faltó anotar, la diferencia real es menor.' : ''}`)];
}

function saldo(e: EntradaDeLecturas): LecturaDelMes[] {
  if (e.saldoAFavorCentimos > 0 || e.saldoDelMesAnteriorCentimos === null || e.estimacion.regimen === 'nrus') return [];
  return [lectura('saldo', 'info', `Quizá tienes ${formatearSoles(e.saldoDelMesAnteriorCentimos)} a favor del mes anterior`, 'Es lo que sale con lo anotado de ese mes (Estimado). Mira tu declaración y, si es así, escríbelo en «Saldo a favor»: baja lo que pagas ahora.')];
}

/** De lo más urgente a lo informativo. */
export function lecturasDelMes(e: EntradaDeLecturas): LecturaDelMes[] {
  return [...queAnotar(e), ...sinFacturar(e), ...loQueMasPesa(e), ...compras(e), vencimiento(e), ...saldo(e), ...ritmo(e)];
}
