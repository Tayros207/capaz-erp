import { diasEntreDias } from '../contratos/mi-dia.js';

// Hasta cuándo se declara cada mes, según el último dígito del RUC. Se COPIA de la tabla de SUNAT, no se calcula: los feriados y los
// días que se declaran no laborables la mueven. Cada diciembre se agrega el año nuevo; mientras falte, se dice que falta.
// Fuentes, leídas el 2026-12-23:
//   declaración y pago: https://www.sunat.gob.pe/orientacion/cronogramas/2026/cObligacionMensual2026.html
//   registros (SIRE):   https://www.sunat.gob.pe/orientacion/cronogramas/cronoRegistroC-V-2026.html
// No se copia la columna de «buenos contribuyentes»: Capaz no sabe quién lo es y esa fecha es posterior a la de su dígito.

/** Una fecha `MM-DD` por grupo de último dígito: 0 · 1 · 2 y 3 · 4 y 5 · 6 y 7 · 8 y 9. */
type Fila = readonly [string, string, string, string, string, string];
type Cronograma = { declaracion: readonly Fila[]; registros: readonly Fila[] };

/** `mes` dos dígitos y los días de cada grupo. */
const fila = (mes: string, ...dias: [number, number, number, number, number, number]): Fila => dias.map((d) => `${mes}-${String(d).padStart(2, '0')}`) as unknown as Fila;

/** Por año del periodo, de enero a diciembre. Lo de diciembre vence en enero del año siguiente. */
const CRONOGRAMAS: Readonly<Record<number, Cronograma>> = {
  2026: {
    declaracion: [
      fila('02', 16, 17, 18, 19, 20, 23), fila('03', 16, 17, 18, 19, 20, 23), fila('04', 17, 20, 21, 22, 23, 24), fila('05', 18, 19, 20, 21, 22, 25),
      fila('06', 15, 16, 17, 18, 19, 22), fila('07', 15, 16, 17, 20, 21, 22), fila('08', 18, 19, 20, 21, 24, 25), fila('09', 15, 16, 17, 18, 21, 22),
      fila('10', 16, 19, 20, 21, 22, 23), fila('11', 16, 17, 18, 19, 20, 23), fila('12', 17, 18, 21, 22, 23, 24), fila('01', 18, 19, 20, 21, 22, 25),
    ],
    registros: [
      fila('02', 13, 16, 17, 18, 19, 20), fila('03', 13, 16, 17, 18, 19, 20), fila('04', 16, 17, 20, 21, 22, 23), fila('05', 15, 18, 19, 20, 21, 22),
      fila('06', 12, 15, 16, 17, 18, 19), fila('07', 14, 15, 16, 17, 20, 21), fila('08', 17, 18, 19, 20, 21, 24), fila('09', 14, 15, 16, 17, 18, 21),
      fila('10', 15, 16, 19, 20, 21, 22), fila('11', 13, 16, 17, 18, 19, 20), fila('12', 16, 17, 18, 21, 22, 23), fila('01', 15, 18, 19, 20, 21, 22),
    ],
  },
};

const GRUPO_DEL_DIGITO = [0, 1, 2, 2, 3, 3, 4, 4, 5, 5] as const;

export type VencimientoDelMes = {
  /** Último día para declarar y pagar. */
  declaracion: string;
  /** Último día para los registros de ventas y compras (SIRE). */
  registros: string;
};

/** Cuándo vence lo de un mes (`AAAA-MM`) para ese RUC; `null` si el RUC no sirve o el cronograma de ese año no está cargado. */
export function vencimientoDelMes(mes: string, ruc: string | null): VencimientoDelMes | null {
  const cronograma = CRONOGRAMAS[Number(mes.slice(0, 4))];
  if (!cronograma || !ruc || !/^[0-9]{11}$/.test(ruc)) return null;
  const n = Number(mes.slice(5, 7));
  const grupo = GRUPO_DEL_DIGITO[Number(ruc.at(-1))] as number;
  const anio = Number(mes.slice(0, 4)) + (n === 12 ? 1 : 0);
  const dia = (tabla: readonly Fila[]) => `${anio}-${tabla[n - 1]?.[grupo]}`;
  return { declaracion: dia(cronograma.declaracion), registros: dia(cronograma.registros) };
}

export const hayCronograma = (anio: number): boolean => anio in CRONOGRAMAS;

/** Por qué no se puede decir la fecha, en palabras; `null` si sí se puede. */
export function faltaParaElVencimiento(mes: string, ruc: string | null): string | null {
  const anio = Number(mes.slice(0, 4));
  if (!hayCronograma(anio)) return `Falta cargar el cronograma de SUNAT de ${anio}: no sabemos hasta cuándo se declara.`;
  return vencimientoDelMes(mes, ruc) ? null : 'Falta el RUC de tu empresa para saber hasta cuándo se declara: anótalo en Ajustes › Empresa.';
}

/** «vence hoy», «vence mañana», «vence en 5 días», «venció hace 2 días». */
export function textoDelPlazo(fecha: string, hoy: string): string {
  const d = diasEntreDias(hoy, fecha);
  if (d === 0) return 'vence hoy';
  if (d === 1) return 'vence mañana';
  if (d > 1) return `vence en ${d} días`;
  return d === -1 ? 'venció ayer' : `venció hace ${-d} días`;
}
