import type { EscenarioDto, MesDelAnalisis, PartidaDeSimulacion, TributosAnalizadosDto, TributosSimuladosDto } from '@capaz/shared';
import type { CategoriaApilada, SerieApilada } from '../../../shared/ui/logica-grafico-apilado.ts';
import type { PuntoDeAvance } from '../../../shared/ui/grafico-de-avance.tsx';
import type { TonoDeInsignia } from '../../../shared/ui/insignia.tsx';
import { nombreDelMes } from '../logica-cobertura.ts';

// De lo que manda el servidor a lo que pintan las tarjetas y los gráficos. Aquí no se calcula ningún tributo.

export const VENTAS = 'var(--color-serie-ventas)';
export const COMPRAS = 'var(--color-serie-compras)';
export const IGV = 'var(--color-serie-igv)';
export const RENTA = 'var(--color-serie-renta)';

export const mesLargo = (mes: string): string => `${nombreDelMes(mes)} de ${mes.slice(0, 4)}`;
const mesCorto = (mes: string): string => nombreDelMes(mes).slice(0, 3);

export const TONO_DE_CONFIANZA: Record<'alta' | 'media' | 'baja', TonoDeInsignia> = { alta: 'exito', media: 'info', baja: 'aviso' };

/** «Faltan 27 días», en dos partes para poder agrandar el número. */
export function cuentaRegresiva(dias: number | null): { numero: string; texto: string; tono: TonoDeInsignia } | null {
  if (dias === null) return null;
  if (dias === 0) return { numero: 'Hoy', texto: 'es el último día', tono: 'peligro' };
  const n = Math.abs(dias);
  const palabra = n === 1 ? 'día' : 'días';
  return dias > 0 ? { numero: String(n), texto: `${palabra} para pagar`, tono: dias <= 7 ? 'aviso' : 'neutro' } : { numero: String(n), texto: `${palabra} de vencido`, tono: 'peligro' };
}

/** Las ventas con lo que falta facturar encima, al lado de las compras. Sin pedidos por facturar, esa parte no sale. */
export function ventasContraCompras(meses: readonly MesDelAnalisis[]): { series: SerieApilada[]; categorias: CategoriaApilada[] } {
  const hayPedidos = meses.some((m) => (m.sinComprobanteCentimos ?? 0) > 0);
  return {
    series: [
      { nombre: 'Ventas anotadas', color: VENTAS, columna: 0 },
      ...(hayPedidos ? [{ nombre: 'Pedidos sin comprobante', color: VENTAS, columna: 0, hueca: true }] : []),
      { nombre: 'Compras anotadas', color: COMPRAS, columna: 1 },
    ],
    categorias: meses.map((m) => ({ corto: mesCorto(m.mes), nombre: mesLargo(m.mes), valores: [m.ventasCentimos, ...(hayPedidos ? [m.sinComprobanteCentimos] : []), m.comprasCentimos] })),
  };
}

export type VistaDeImpuestos = 'anotado' | 'facturandoTodo';

/** IGV y renta de cada mes. Una sola vista a la vez: lo declarable y lo proyectado no comparten gráfico. */
export function impuestosPorMes(meses: readonly MesDelAnalisis[], vista: VistaDeImpuestos): { series: SerieApilada[]; categorias: CategoriaApilada[]; sinCifra: string[] } {
  const hueca = vista === 'facturandoTodo';
  return {
    series: [{ nombre: 'IGV', color: IGV, columna: 0, hueca }, { nombre: 'Renta', color: RENTA, columna: 0, hueca }],
    categorias: meses.map((m) => ({ corto: mesCorto(m.mes), nombre: mesLargo(m.mes), valores: [m[vista]?.igvCentimos ?? null, m[vista]?.rentaCentimos ?? null] })),
    sinCifra: meses.filter((m) => m[vista] === null).map((m) => nombreDelMes(m.mes)),
  };
}

/** Con qué vista conviene abrir: lo anotado si algún mes tiene cifra; si no, lo que saldría de facturar todo. */
export const vistaInicial = (meses: readonly MesDelAnalisis[]): VistaDeImpuestos => (meses.some((m) => m.anotado !== null) || !meses.some((m) => m.facturandoTodo !== null) ? 'anotado' : 'facturandoTodo');

export const puntosDelMes = ({ dias, mes }: Pick<TributosAnalizadosDto, 'dias' | 'mes'>): PuntoDeAvance[] =>
  dias.map((d) => ({ corto: String(d.dia), nombre: `${d.dia} de ${nombreDelMes(mes)}`, real: d.vendidoCentimos, proyectado: d.proyectadoCentimos }));

const NOMBRE_DE_PARTIDA: Record<PartidaDeSimulacion, string> = { anotado: 'Lo anotado', facturando_todo: 'Todo lo vendido', proyeccion: 'El cierre proyectado', cero: 'Desde cero' };

/** Solo se ofrece partir de lo que tiene cifra; «desde cero» siempre se puede. */
export const partidasPosibles = (escenarios: readonly EscenarioDto[]): Array<{ valor: PartidaDeSimulacion; texto: string }> =>
  [...escenarios.filter((x) => x.cifra !== null).map((x) => x.clave), 'cero' as const].map((valor) => ({ valor, texto: NOMBRE_DE_PARTIDA[valor] }));

/** Lo que cambia el total de cada forma de comprar, y cuánto más cuesta la boleta. */
export function resultadoDeSimular(r: Pick<TributosSimuladosDto, 'antes' | 'conFactura' | 'conBoleta'>, con: 'factura' | 'boleta') {
  const despues = con === 'factura' ? r.conFactura : r.conBoleta;
  if (!r.antes || !despues || !r.conFactura || !r.conBoleta) return null;
  return {
    totalCentimos: despues.totalAPagarCentimos,
    cambioCentimos: despues.totalAPagarCentimos - r.antes.totalAPagarCentimos,
    igvCentimos: despues.igvPorPagarCentimos,
    rentaCentimos: despues.pagoACuentaCentimos,
    aFavorCentimos: despues.saldoAFavorSiguienteCentimos,
    boletaCuestaCentimos: r.conBoleta.totalAPagarCentimos - r.conFactura.totalAPagarCentimos,
  };
}
