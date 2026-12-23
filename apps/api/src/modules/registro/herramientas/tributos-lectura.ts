import {
  acumularAnio, avisoDeUit, estimarMes, mesesAntes, MESES_DEL_ANALISIS, rangoDelMes, SELLO_DE_ESTIMADO,
  type EntradaDelAnalisis, type EntradaDelMes, type PoliticaFiscalDto, type TributosAcumuladosDto, type TributosEstimadosDto,
} from '@capaz/shared';
import type { ContextoDeHerramienta } from '../../../core/herramientas/tipos.js';
import type { RegistroDePedidosDelPeriodo } from '../../../core/pedidos-del-periodo/registro-de-pedidos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { datosFiscalesDeLaEmpresa } from '../repositories/politica-fiscal.repository.js';
import { totalesPorCategoria } from '../repositories/reportes.repository.js';
import { avisosDeLibros, type Libros } from './libros.js';

// Junta lo que hace falta para estimar un mes o sumar el año. La cuenta es de `@capaz/shared`; aquí solo se lee.

export type DatosTributarios = { libros: Libros; politica: PoliticaFiscalDto; hoy: string };

/** Sin poder ver los pedidos no se sabe si falta facturar alguno: se dice. Si la empresa no usa Pedidos, no hay nada que avisar. */
const avisoDePedidos = (p: { pedidos: unknown; sinModulo: boolean }): string[] =>
  p.pedidos === null && !p.sinModulo ? ['No puedes ver los pedidos de toda la empresa: no se sabe si queda alguno sin comprobante.'] : [];

type Vendidos = Awaited<ReturnType<RegistroDePedidosDelPeriodo['leer']>>;
export type OpcionesDelMes = { mes: string; saldoAFavorCentimos: number };

async function entradaDelMes(tx: Transaccion, ctx: ContextoDeHerramienta, vendidos: Vendidos, { libros, politica, hoy }: DatosTributarios, { mes, saldoAFavorCentimos }: OpcionesDelMes): Promise<EntradaDelMes> {
  const rango = rangoDelMes(mes);
  const salidas = (await totalesPorCategoria(tx, ctx, rango.desde, rango.hasta)).filter((t) => t.tipo === 'egreso');
  return {
    mes,
    hoy,
    ventas: libros.ventasDe(mes),
    compras: libros.comprasDe(mes),
    comprobantes: libros.comprobantes,
    pedidos: vendidos.pedidos,
    movimientos: salidas.map((t) => ({ tipo: t.tipo, transferenciaId: null, montoCentimos: t.totalCentimos })),
    politica,
    fiscal: await datosFiscalesDeLaEmpresa(tx),
    saldoAFavorCentimos,
    lectura: libros.compras,
    facturasAnuladas: new Map(libros.documentos.filter((d) => d.anuladoEn).map((d) => [d.id, d.comprobante])),
    avisos: [...avisosDeLibros(libros), ...avisoDePedidos(vendidos)],
  };
}

export const estimarElMes = async (tx: Transaccion, ctx: ContextoDeHerramienta, pedidos: RegistroDePedidosDelPeriodo, d: DatosTributarios, o: OpcionesDelMes): Promise<TributosEstimadosDto> =>
  estimarMes(await entradaDelMes(tx, ctx, await pedidos.leer(tx, ctx, rangoDelMes(o.mes)), d, o));

/** Lo mismo que estima el mes, más los pedidos de los doce meses que mira el análisis. */
export async function entradaDelAnalisis(
  tx: Transaccion, ctx: ContextoDeHerramienta, pedidos: RegistroDePedidosDelPeriodo, d: DatosTributarios, o: OpcionesDelMes & { conDias: boolean },
): Promise<EntradaDelAnalisis> {
  const { pedidos: todos, sinModulo } = await pedidos.leer(tx, ctx, { desde: `${mesesAntes(o.mes, MESES_DEL_ANALISIS - 1)}-01`, hasta: rangoDelMes(o.mes).hasta });
  const delMes = await entradaDelMes(tx, ctx, { pedidos: todos && todos.filter((p) => p.fecha.startsWith(o.mes)), sinModulo }, d, o);
  return { delMes, ventasDe: d.libros.ventasDe, comprasDe: d.libros.comprasDe, pedidos: todos, sinModuloDePedidos: sinModulo, conDias: o.conDias };
}

/** Tope de ventas de un mes en la categoría más alta del Nuevo RUS. */
const TOPE_MENSUAL_DEL_NRUS_CENTIMOS = 800_000;

export function sumarElAnio({ libros, politica, hoy }: DatosTributarios, anio: number): TributosAcumuladosDto {
  const a = acumularAnio({ anio, hasta: hoy.slice(0, 7), regimen: politica.regimen, ventasDe: libros.ventasDe, comprasDe: libros.comprasDe });
  const pasados = politica.regimen === 'nrus' ? a.meses.filter((m) => m.ingresosCentimos > TOPE_MENSUAL_DEL_NRUS_CENTIMOS).map((m) => m.mes) : [];
  return {
    anio,
    estimado: true,
    sello: SELLO_DE_ESTIMADO,
    regimen: politica.regimen,
    regimenConfirmado: politica.personalizada,
    ...a,
    esMinimo: a.mesesSinVentas.length > 0,
    avisos: [
      ...(a.mesesSinVentas.length > 0 ? ['Hay meses sin ventas anotadas: lo sumado es un mínimo, no el total del año.'] : []),
      ...avisosDeLibros(libros),
      ...(pasados.length > 0 ? [`Meses con más de S/ 8,000 de ventas, el tope mensual del Nuevo RUS: ${pasados.join(', ')}.`] : []),
      ...(politica.personalizada ? [] : ['Por confirmar con tu contador: nadie guardó el régimen de la empresa y los topes son los del de partida.']),
      ...(politica.regimen === 'rmt' ? avisoDeUit(anio) : []),
    ],
  };
}
