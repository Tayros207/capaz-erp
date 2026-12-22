import type { PeriodoDePago, SituacionDeFilaDePago } from '@capaz/shared';
import { proponerDescuentos, sugerirDescuentoPorFaltas, type AdelantoPorDescontar, type DescuentoPropuesto } from './pago.js';
import { periodoPorPagar, type Periodo } from './periodo-de-pago.js';

// La pantalla de pagar, pura: por cada persona, qué período toca, si ya hay un pago guardado y, si no, qué se propone.

export type PagoVivo = { id: string; estado: 'pendiente' | 'pagado'; periodoDesde: string; periodoHasta: string; aPagarCentimos: number };
export type AcuerdoVigente = { periodo: PeriodoDePago; montoCentimos: number; porFaltaCentimos?: number | null };
export type Marca = { fecha: string; estado: string };
export type ConteoDeAsistencia = { presentes: number; tardanzas: number; faltas: number; permisos: number; descansos: number };

export type EntradaDeFila = {
  hoy: string;
  acuerdo: AcuerdoVigente | null;
  /** El `vigente_desde` del primer acuerdo de la persona: desde cuándo se lleva su cuenta. */
  controlDesde: string | null;
  /** Hasta qué día está pagada sin huecos (`coberturaDePagos`), no el último día pagado. */
  ultimoPagadoHasta: string | null;
  /** Si tras ese día quedó un hueco, dónde empieza el siguiente período ya pagado. */
  siguientePagadoDesde?: string | null;
  /** Sus pagos vivos (por pagar y pagados recientes). */
  pagos: readonly PagoVivo[];
  /** Sus adelantos que el servidor puede descontar (confirmados y con saldo). */
  adelantos: readonly AdelantoPorDescontar[];
  marcas: readonly Marca[];
};

export type FilaCalculada = {
  situacion: SituacionDeFilaDePago;
  periodo: Periodo | null;
  pagoId: string | null;
  propuesta: { baseCentimos: number; descuentos: DescuentoPropuesto[]; aPagarCentimos: number } | null;
  /** Los adelantos con saldo y lo que se propone tomar de cada uno (0 cuando ya hay un pago guardado). */
  adelantos: DescuentoPropuesto[];
  asistencia: ConteoDeAsistencia | null;
  /** Solo con propuesta: lo que se sugiere descontar por las faltas del período. No está aplicado. */
  faltaSugerida: { faltas: number; montoCentimos: number } | null;
  /**
   * Con propuesta: el período no es uno entero (se cambió cada cuánto se le paga, o un pago cortó el período). El monto
   * del acuerdo no corresponde a esos días y no se prorratea: alguien tiene que escribir cuánto le toca.
   */
  periodoRecortado: boolean;
  /** Lo que falta entregar en esta fila; `null` si no hay nada por pagar o si aún no se sabe (período recortado). */
  porPagarCentimos: number | null;
};

const CLAVE_DE_ESTADO: Readonly<Record<string, keyof ConteoDeAsistencia>> = { presente: 'presentes', tardanza: 'tardanzas', falta: 'faltas', permiso: 'permisos', descanso: 'descansos' };

export function contarAsistencia(marcas: readonly Marca[], periodo: Periodo): ConteoDeAsistencia {
  const conteo: ConteoDeAsistencia = { presentes: 0, tardanzas: 0, faltas: 0, permisos: 0, descansos: 0 };
  for (const m of marcas) {
    const clave = CLAVE_DE_ESTADO[m.estado];
    if (clave && m.fecha >= periodo.desde && m.fecha <= periodo.hasta) conteo[clave] += 1;
  }
  return conteo;
}

const periodoDe = (p: PagoVivo): Periodo => ({ desde: p.periodoDesde, hasta: p.periodoHasta });
const sinTomar = (adelantos: readonly AdelantoPorDescontar[]): DescuentoPropuesto[] => proponerDescuentos(0, adelantos);

function filaDePagoGuardado(e: EntradaDeFila, pago: PagoVivo, situacion: SituacionDeFilaDePago): FilaCalculada {
  const periodo = periodoDe(pago);
  return { situacion, periodo, pagoId: pago.id, propuesta: null, adelantos: sinTomar(e.adelantos), asistencia: contarAsistencia(e.marcas, periodo), faltaSugerida: null, periodoRecortado: false, porPagarCentimos: pago.estado === 'pendiente' ? pago.aPagarCentimos : null };
}

/**
 * La fila de una persona. Orden de decisión: un pago ya guardado por pagar manda (el más antiguo); sin acuerdo no se
 * puede proponer; si está al día se muestra su último pago; si no, se propone el período que toca.
 */
export function calcularFila(e: EntradaDeFila): FilaCalculada {
  const pendiente = e.pagos.filter((p) => p.estado === 'pendiente').sort((a, b) => a.periodoDesde.localeCompare(b.periodoDesde))[0];
  if (pendiente) return filaDePagoGuardado(e, pendiente, pendiente.periodoHasta < e.hoy ? 'atrasado' : 'por_pagar');
  if (!e.acuerdo || !e.controlDesde) return { situacion: 'sin_acuerdo', periodo: null, pagoId: null, propuesta: null, adelantos: sinTomar(e.adelantos), asistencia: null, faltaSugerida: null, periodoRecortado: false, porPagarCentimos: null };
  const toca = periodoPorPagar({ tipo: e.acuerdo.periodo, hoy: e.hoy, controlDesde: e.controlDesde, ultimoPagadoHasta: e.ultimoPagadoHasta, siguientePagadoDesde: e.siguientePagadoDesde });
  if (toca.alDia) {
    const ultimo = e.pagos.filter((p) => p.estado === 'pagado').sort((a, b) => b.periodoHasta.localeCompare(a.periodoHasta))[0];
    if (ultimo) return filaDePagoGuardado(e, ultimo, 'pagado');
    return { situacion: 'pagado', periodo: toca.periodo, pagoId: null, propuesta: null, adelantos: sinTomar(e.adelantos), asistencia: contarAsistencia(e.marcas, toca.periodo), faltaSugerida: null, periodoRecortado: false, porPagarCentimos: null };
  }
  const baseCentimos = e.acuerdo.montoCentimos;
  const descuentos = proponerDescuentos(baseCentimos, e.adelantos);
  const aPagarCentimos = baseCentimos - descuentos.reduce((s, d) => s + d.montoCentimos, 0);
  const asistencia = contarAsistencia(e.marcas, toca.periodo);
  return {
    situacion: toca.atrasado ? 'atrasado' : 'por_pagar',
    periodo: toca.periodo,
    pagoId: null,
    // En un período recortado el monto del acuerdo no es lo que toca: no se propone nada (ni cuenta, ni adelantos, ni
    // faltas) ni se suma a lo por pagar, hasta que alguien escriba cuánto le toca por esos días. No se prorratea.
    propuesta: toca.recortado ? null : { baseCentimos, descuentos: descuentos.filter((d) => d.montoCentimos > 0), aPagarCentimos },
    adelantos: toca.recortado ? sinTomar(e.adelantos) : descuentos,
    asistencia,
    faltaSugerida: toca.recortado ? null : sugerirDescuentoPorFaltas(asistencia.faltas, e.acuerdo.porFaltaCentimos ?? null, aPagarCentimos),
    periodoRecortado: toca.recortado,
    porPagarCentimos: toca.recortado ? null : aPagarCentimos,
  };
}

const ORDEN: Readonly<Record<SituacionDeFilaDePago, number>> = { atrasado: 0, por_pagar: 1, sin_acuerdo: 2, pagado: 3 };

/** Primero lo atrasado, luego lo que toca, los que no tienen acuerdo y al final los ya pagados; dentro, por nombre. */
export const compararFilas = (a: { situacion: SituacionDeFilaDePago; nombre: string }, b: { situacion: SituacionDeFilaDePago; nombre: string }): number =>
  ORDEN[a.situacion] - ORDEN[b.situacion] || a.nombre.localeCompare(b.nombre, 'es');
