import type { Regimen } from '../contratos/fiscal.js';
import type { ComprobanteDto } from '../contratos/registro-comprobantes.js';
import type { LecturaDeCompras, TributosEstimadosDto } from '../contratos/registro-tributos.js';
import { alertasFiscales, type DineroQueSale } from './alertas.js';
import { faltaParaElVencimiento, vencimientoDelMes } from './cronograma.js';
import { avisoDeUit, avisosDeLaTasa, completitudDelMes, ingresosHastaElMes, SELLO_DE_ESTIMADO, type PedidoDelPeriodo } from './estimacion.js';
import { liquidar, type Liquidacion } from './liquidacion.js';
import type { FilaDeRegistro } from './registros.js';

// La estimación de un mes, armada con las mismas piezas que la «Declaración del mes»: por eso dan lo mismo al céntimo.

export type EntradaDelMes = {
  /** `AAAA-MM`. */
  mes: string;
  hoy: string;
  /** Los registros del mes ya armados. */
  ventas: readonly FilaDeRegistro[];
  compras: readonly FilaDeRegistro[];
  /** Todos los anotados desde enero de ese año: de ahí sale lo vendido en el año. */
  comprobantes: readonly ComprobanteDto[];
  /** `null`: no se pudieron ver. */
  pedidos: readonly PedidoDelPeriodo[] | null;
  movimientos: readonly DineroQueSale[];
  politica: { regimen: Regimen; tasaDeRentaMilesimas: number | null; personalizada: boolean };
  fiscal: { razonSocial: string | null; ruc: string | null };
  saldoAFavorCentimos: number;
  lectura: LecturaDeCompras;
  facturasAnuladas: ReadonlyMap<string, string> | null;
  /** Lo que hay que decir de cómo se leyeron los datos. */
  avisos: readonly string[];
};

export const cifraDe = (l: Liquidacion): NonNullable<TributosEstimadosDto['cifra']> => ({
  igvDeVentasCentimos: l.igvDeVentasCentimos,
  igvDeComprasCentimos: l.igvDeComprasCentimos,
  saldoAFavorAnteriorCentimos: l.saldoAFavorAnteriorCentimos,
  igvPorPagarCentimos: l.igvPorPagarCentimos,
  saldoAFavorSiguienteCentimos: l.saldoAFavorSiguienteCentimos,
  ingresosNetosCentimos: l.ingresosNetosCentimos,
  tasaDeRentaMilesimas: l.tasaDeRentaMilesimas,
  pagoACuentaCentimos: l.pagoACuentaCentimos,
  totalAPagarCentimos: l.totalAPagarCentimos,
});

export function estimarMes(e: EntradaDelMes): TributosEstimadosDto {
  const { regimen, tasaDeRentaMilesimas, personalizada } = e.politica;
  const anio = Number(e.mes.slice(0, 4));
  const completitud = completitudDelMes({ ventas: e.ventas, compras: e.compras, comprobantes: e.comprobantes, pedidos: e.pedidos });
  const acumulado = { ingresosCentimos: ingresosHastaElMes(e.comprobantes, e.mes), anio };
  const liquidacion = liquidar(e.ventas, e.compras, regimen, e.saldoAFavorCentimos, tasaDeRentaMilesimas, acumulado);
  const estado = regimen === 'nrus' ? 'no_calcula' : completitud.completo ? 'estimado' : 'incompleto';
  const enCurso = e.mes === e.hoy.slice(0, 7);
  return {
    mes: e.mes,
    estimado: true,
    sello: SELLO_DE_ESTIMADO,
    estado,
    enCurso,
    regimen,
    regimenConfirmado: personalizada,
    cifra: estado === 'estimado' ? cifraDe(liquidacion) : null,
    completitud,
    compras: e.lectura,
    vencimiento: vencimientoDelMes(e.mes, e.fiscal.ruc),
    sinVencimiento: faltaParaElVencimiento(e.mes, e.fiscal.ruc),
    alertas: alertasFiscales({ ventas: e.ventas, compras: e.compras, pedidos: e.pedidos ?? [], comprobantes: e.comprobantes, movimientos: e.movimientos, regimen, fiscal: e.fiscal, facturasAnuladas: e.facturasAnuladas }),
    avisos: [
      ...(estado === 'no_calcula' ? ['El Nuevo RUS paga una cuota fija al mes: aquí no se calcula.'] : []),
      ...(enCurso && estado === 'estimado' ? ['El mes todavía no termina: es lo que va hasta hoy.'] : []),
      ...e.avisos,
      ...(regimen === 'nrus' ? [] : avisosDeLaTasa(liquidacion, { tasaDeRentaMilesimas, personalizada }, acumulado)),
      ...(regimen === 'rmt' ? avisoDeUit(anio) : []),
    ],
  };
}
