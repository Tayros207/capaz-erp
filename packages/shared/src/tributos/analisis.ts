import type { ClaveDeEscenario, DiaDelAnalisis, MesDelAnalisis, TributosAnalizadosDto } from '../contratos/registro-analisis-tributos.js';
import { diasEntreDias } from '../contratos/mi-dia.js';
import { vencimientoDelMes } from './cronograma.js';
import { completitudDelMes, ingresosDe, type PedidoDelPeriodo } from './estimacion.js';
import { armarEscenarios, filaAparte, pedidosPorFacturar, type EntradaDeEscenarios, type EscenariosDelMes } from './escenarios.js';
import { lecturasDelMes } from './lecturas.js';
import { liquidar } from './liquidacion.js';
import { estimarMes, type EntradaDelMes } from './mes.js';
import { mesesAntes, MESES_DE_REFERENCIA, type MesDeReferencia, type Proyeccion } from './proyeccion.js';
import { mesesDelAnio, rangoDelMes, type FilaDeRegistro } from './registros.js';

// El análisis de un mes: lo estimado, sus tres escenarios, los doce últimos meses, el día a día y las lecturas. Puro: el servidor solo lee.

export const MESES_DEL_ANALISIS = 12;

export type EntradaDelAnalisis = {
  /** Lo mismo con que se estima el mes: por eso «Con lo anotado» da igual que `tributos_estimar`. */
  delMes: EntradaDelMes;
  ventasDe: (mes: string) => readonly FilaDeRegistro[];
  comprasDe: (mes: string) => readonly FilaDeRegistro[];
  /** Los de los doce meses; `null` si no se pueden ver todos. */
  pedidos: readonly PedidoDelPeriodo[] | null;
  sinModuloDePedidos: boolean;
  conDias: boolean;
};

type Libro = {
  ventas: (mes: string) => readonly FilaDeRegistro[];
  compras: (mes: string) => readonly FilaDeRegistro[];
  pedidos: (mes: string) => readonly PedidoDelPeriodo[] | null;
  acumulado: (mes: string) => number;
};

/** Cada mes se arma una sola vez: el análisis lo mira varias. */
function libroDe(e: EntradaDelAnalisis): Libro {
  const recordar = <T>(leer: (mes: string) => T) => {
    const vistos = new Map<string, T>();
    return (mes: string): T => {
      if (!vistos.has(mes)) vistos.set(mes, leer(mes));
      return vistos.get(mes) as T;
    };
  };
  const ventas = recordar(e.ventasDe);
  return {
    ventas,
    compras: recordar(e.comprasDe),
    pedidos: recordar((mes) => e.pedidos && e.pedidos.filter((p) => p.fecha.startsWith(mes))),
    acumulado: recordar((mes) => mesesDelAnio(Number(mes.slice(0, 4))).filter((m) => m <= mes).reduce((s, m) => s + ingresosDe(ventas(m)), 0)),
  };
}

const base = (pedidos: readonly PedidoDelPeriodo[]): number => pedidos.reduce((s, p) => s + p.totalCentimos - p.igvCentimos, 0);
const igv = (pedidos: readonly PedidoDelPeriodo[]): number => pedidos.reduce((s, p) => s + p.igvCentimos, 0);

function mesDelAnalisis(e: EntradaDelAnalisis, l: Libro, mes: string): MesDelAnalisis & { saldoAFavorSiguiente: number | null } {
  const { politica, comprobantes, saldoAFavorCentimos } = e.delMes;
  const ventas = l.ventas(mes);
  const compras = l.compras(mes);
  const pedidos = l.pedidos(mes);
  const sin = pedidosPorFacturar({ pedidos, comprobantes });
  const completo = completitudDelMes({ ventas, compras, comprobantes, pedidos }).completo;
  // El saldo a favor solo se conoce para el mes que se está viendo: en los demás no se supone ninguno.
  const saldoDelMes = mes === e.delMes.mes ? saldoAFavorCentimos : 0;
  const con = (extra: readonly PedidoDelPeriodo[]) => {
    const filas = extra.length === 0 ? ventas : [...ventas, filaAparte(mes, '01', base(extra), igv(extra))];
    return liquidar(filas, compras, politica.regimen, saldoDelMes, politica.tasaDeRentaMilesimas, { ingresosCentimos: l.acumulado(mes) + base(extra), anio: Number(mes.slice(0, 4)) });
  };
  const calcula = politica.regimen !== 'nrus';
  const anotado = calcula && completo ? con([]) : null;
  const todo = calcula && pedidos !== null && (sin.length > 0 || ventas.some((f) => !f.anulado)) ? con(sin) : null;
  return {
    mes,
    ventasCentimos: ingresosDe(ventas),
    comprasCentimos: ingresosDe(compras),
    sinComprobanteCentimos: pedidos === null ? null : base(sin),
    anotado: anotado && { igvCentimos: anotado.igvPorPagarCentimos, rentaCentimos: anotado.pagoACuentaCentimos },
    facturandoTodo: todo && { igvCentimos: todo.igvPorPagarCentimos, rentaCentimos: todo.pagoACuentaCentimos },
    saldoAFavorSiguiente: anotado?.saldoAFavorSiguienteCentimos ?? null,
  };
}

const tieneDatos = (m: MesDelAnalisis) => m.ventasCentimos !== 0 || m.comprasCentimos !== 0 || (m.sinComprobanteCentimos ?? 0) !== 0;

function referencias(l: Libro, meses: readonly MesDelAnalisis[], mes: string): MesDeReferencia[] {
  return meses.filter((m) => m.mes < mes && m.mes >= mesesAntes(mes, MESES_DE_REFERENCIA)).map((m) => {
    const compras = l.compras(m.mes).filter((f) => !f.anulado && f.suma);
    return { mes: m.mes, vendidoCentimos: m.ventasCentimos + (m.sinComprobanteCentimos ?? 0), igvDeComprasCentimos: compras.length === 0 ? null : liquidar([], compras, 'rmt').igvDeComprasCentimos };
  });
}

/** Lo vendido sumado día por día y, desde hoy, la recta hasta el cierre proyectado. */
export function diasDelMes(e: { mes: string; hoy: string; ventas: readonly FilaDeRegistro[]; sin: readonly PedidoDelPeriodo[]; proyeccion: Proyeccion | null }): DiaDelAnalisis[] {
  const D = Number(rangoDelMes(e.mes).hasta.slice(8));
  const actual = e.hoy.slice(0, 7);
  if (e.mes > actual) return [];
  const ultimo = e.mes < actual ? D : Number(e.hoy.slice(8));
  const porDia = Array.from({ length: D + 1 }, () => 0);
  // Lo fechado después de hoy cuenta hoy, para que la línea termine en lo mismo que dicen las tarjetas.
  const anotar = (fecha: string, centimos: number) => { porDia[Math.min(ultimo, fecha.startsWith(e.mes) ? Number(fecha.slice(8)) : 1)]! += centimos; };
  for (const f of e.ventas) if (f.suma) anotar(f.fecha, f.baseCentimos + f.noGravadoCentimos);
  for (const p of e.sin) anotar(p.fecha, p.totalCentimos - p.igvCentimos);
  const vendido = porDia.slice(0, ultimo + 1).reduce((s, n) => s + n, 0);
  let suma = 0;
  return Array.from({ length: D }, (_, i): DiaDelAnalisis => {
    const dia = i + 1;
    if (dia <= ultimo) suma += porDia[dia]!;
    const p = e.proyeccion;
    return {
      dia,
      vendidoCentimos: dia <= ultimo ? suma : null,
      proyectadoCentimos: p && p.faltan > 0 && dia >= p.transcurridos ? vendido + Math.round((p.porVenderCentimos * (dia - p.transcurridos)) / p.faltan) : null,
    };
  });
}

const parteConComprobante = (anotadoCentimos: number, sinCentimos: number | null): number | null => {
  const conComprobante = Math.max(0, anotadoCentimos);
  return sinCentimos === null || conComprobante + sinCentimos <= 0 ? null : Math.floor((conComprobante * 100) / (conComprobante + sinCentimos));
};

/** El mes anterior a hoy, si su plazo sigue abierto y no es el que se mira. */
function porDeclarar(mes: string, hoy: string, ruc: string | null): TributosAnalizadosDto['porDeclarar'] {
  const anterior = mesesAntes(hoy.slice(0, 7), 1);
  const v = vencimientoDelMes(anterior, ruc);
  return v && anterior !== mes && v.declaracion >= hoy ? { mes: anterior, vence: v.declaracion } : null;
}

/** Lo que necesitan los escenarios (y el simulador) para armarse. */
export function entradaDeEscenarios(e: EntradaDelAnalisis): { entrada: EntradaDeEscenarios; meses: ReturnType<typeof mesDelAnalisis>[] } {
  const { mes } = e.delMes;
  const l = libroDe(e);
  const meses = Array.from({ length: MESES_DEL_ANALISIS }, (_, i) => mesDelAnalisis(e, l, mesesAntes(mes, MESES_DEL_ANALISIS - 1 - i)));
  return { meses, entrada: { delMes: e.delMes, estimacion: estimarMes(e.delMes), acumuladoCentimos: l.acumulado(mes), sinModuloDePedidos: e.sinModuloDePedidos, anteriores: referencias(l, meses, mes) } };
}

/** Lo anotado manda si está completo; si no, lo vendido; si tampoco, el cierre proyectado. */
export const escenarioPrincipal = (x: Pick<EscenariosDelMes, 'todos'>): ClaveDeEscenario | null => x.todos.find((t) => t.dto.cifra !== null)?.dto.clave ?? null;

export function analizarTributos(e: EntradaDelAnalisis): TributosAnalizadosDto {
  const { mes, hoy, fiscal, ventas, compras, politica, saldoAFavorCentimos } = e.delMes;
  const { entrada, meses } = entradaDeEscenarios(e);
  const { estimacion } = entrada;
  const x = armarEscenarios(entrada);
  const escenarios = x.todos.map((t) => t.dto);
  const principal = escenarioPrincipal(x);
  const elMes = meses.at(-1)!;
  const primero = meses.findIndex(tieneDatos);
  const saldoAnterior = meses.at(-2)?.saldoAFavorSiguiente ?? 0;
  const saldoDelMesAnteriorCentimos = saldoAnterior > 0 ? saldoAnterior : null;
  return {
    mes,
    hoy,
    estimacion,
    escenarios,
    principal,
    diasParaVencer: estimacion.vencimiento ? diasEntreDias(hoy, estimacion.vencimiento.declaracion) : null,
    ventasConComprobantePorcentaje: parteConComprobante(elMes.ventasCentimos, elMes.sinComprobanteCentimos),
    saldoAFavorDelMesAnteriorCentimos: saldoDelMesAnteriorCentimos,
    porDeclarar: porDeclarar(mes, hoy, fiscal.ruc),
    meses: primero === -1 ? [] : meses.slice(primero).map(({ saldoAFavorSiguiente: _s, ...m }) => m),
    dias: e.conDias ? diasDelMes({ mes, hoy, ventas, sin: pedidosPorFacturar(e.delMes), proyeccion: x.proyeccion }) : [],
    lecturas: lecturasDelMes({
      estimacion, hoy, escenarios, principal, proyeccion: x.proyeccion, vendidoCentimos: x.vendidoCentimos, saldoAFavorCentimos, saldoDelMesAnteriorCentimos,
      igvSinCreditoCentimos: liquidar([], compras, politica.regimen).igvSinCreditoCentimos,
    }),
  };
}
