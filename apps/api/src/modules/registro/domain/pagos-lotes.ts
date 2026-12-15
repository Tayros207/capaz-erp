import type { MonedaDePago } from '@capaz/shared';
import { cuentaSirveParaPagar, type CuentaParaPagar } from './cuentas-de-proveedor.js';
import type { EstadoDeDeuda } from './deuda.js';
import { nombreDeEstadoDePago, puedePasar, type EstadoDePago } from './pagos-estados.js';
import { cabeEnElTopePorDia, type LimitesDePago } from './pagos-limites.js';
import { deudaSePuedePagar } from './pagos-saldo.js';
import { rechazadaDePago, type ReglaDePago } from './regla.js';

// Reglas de los lotes de pago (§5.4, §5.5, §5.6). Un lote junta pagos aprobados de una sola moneda para pagarlos en el banco;
// el tope por día se mide sobre lo que sale por lotes ese día. Puro: la base solo guarda los estados.

export type EstadoDeLote = 'armado' | 'exportado' | 'cerrado' | 'anulado';

const NOMBRE_DE_LOTE: Readonly<Record<EstadoDeLote, string>> = { armado: 'armado', exportado: 'exportado', cerrado: 'cerrado', anulado: 'anulado' };
export const nombreDeEstadoDeLote = (estado: EstadoDeLote): string => NOMBRE_DE_LOTE[estado];

/** Cuántos problemas se nombran en un mensaje; el resto se resume. */
const MAXIMO_DE_PROBLEMAS_EN_MENSAJE = 5;

export type PagoParaArmar = {
  codigo: string;
  estado: EstadoDePago;
  montoCentimos: number;
  moneda: MonedaDePago;
  proveedorId: string;
  /** Estado de la deuda del pago. */
  deudaEstado: EstadoDeDeuda;
  deudaTipo: string;
  cuenta: CuentaParaPagar | null;
};

function resumirProblemas(problemas: readonly string[]): string {
  const vistos = problemas.slice(0, MAXIMO_DE_PROBLEMAS_EN_MENSAJE).join(' ');
  const resto = problemas.length - MAXIMO_DE_PROBLEMAS_EN_MENSAJE;
  return resto > 0 ? `${vistos} (y ${resto} problema${resto === 1 ? '' : 's'} más)` : vistos;
}

/** Los problemas de cada pago para entrar a un lote o para exportarlo: estado, cuenta de destino y deuda, comprobados de nuevo. */
export function problemasDePagoParaElLote(p: PagoParaArmar, estadoEsperado: EstadoDePago): string[] {
  const problemas: string[] = [];
  if (p.estado !== estadoEsperado) problemas.push(`${p.codigo} está ${nombreDeEstadoDePago(p.estado)}: solo entra un pago ${nombreDeEstadoDePago(estadoEsperado)}.`);
  const cuenta = cuentaSirveParaPagar(p.cuenta, p.proveedorId, p.moneda);
  if (!cuenta.ok) problemas.push(`${p.codigo}: ${cuenta.mensaje}`);
  const deuda = deudaSePuedePagar({ tipo: p.deudaTipo, estado: p.deudaEstado });
  if (!deuda.ok) problemas.push(`${p.codigo}: ${deuda.mensaje}`);
  return problemas;
}

export type DatosParaArmar = {
  pagos: readonly PagoParaArmar[];
  limites: LimitesDePago;
  /** Lo que ya sale hoy por otros lotes vivos en esa moneda (en lote o pagado). */
  comprometidoEnLotesDelDiaCentimos: number;
};

/**
 * Armar un lote: solo pagos `aprobado`, de una sola moneda, cada uno con su cuenta de destino todavía verificada y su deuda
 * todavía abierta; y el total del lote, sumado a lo que ya sale hoy por otros lotes, no pasa el máximo por día.
 */
export function evaluarArmado(d: DatosParaArmar): ReglaDePago<{ moneda: MonedaDePago; totalCentimos: number }> {
  if (d.pagos.length === 0) return rechazadaDePago('argumentos_invalidos', 'Elige al menos un pago para el lote.');
  const monedas = [...new Set(d.pagos.map((p) => p.moneda))];
  if (monedas.length > 1) return rechazadaDePago('conflicto', 'Un lote lleva pagos de una sola moneda: arma uno para soles y otro para dólares.');
  const moneda = monedas[0]!;
  const problemas = d.pagos.flatMap((p) => problemasDePagoParaElLote(p, 'aprobado'));
  if (problemas.length > 0) return rechazadaDePago('conflicto', `No se puede armar el lote. ${resumirProblemas(problemas)}`);
  const totalCentimos = d.pagos.reduce((t, p) => t + p.montoCentimos, 0);
  const dia = cabeEnElTopePorDia(totalCentimos, d.comprometidoEnLotesDelDiaCentimos, moneda, d.limites);
  if (!dia.ok) return rechazadaDePago('conflicto', `El lote no cabe hoy. ${dia.mensaje}`);
  return { ok: true, moneda, totalCentimos };
}

/** Exportar vuelve a comprobar la cuenta de cada pago y su deuda: la cuenta pudo inactivarse después de aprobar. */
export function evaluarExportacion(estado: EstadoDeLote, pagos: readonly PagoParaArmar[]): ReglaDePago {
  if (estado !== 'armado' && estado !== 'exportado') return rechazadaDePago('conflicto', `Un lote ${nombreDeEstadoDeLote(estado)} no se exporta: solo uno armado o exportado.`);
  if (pagos.length === 0) return rechazadaDePago('conflicto', 'El lote no tiene pagos.');
  const problemas = pagos.flatMap((p) => problemasDePagoParaElLote(p, 'en_lote'));
  if (problemas.length > 0) return rechazadaDePago('conflicto', `No se puede exportar el lote. ${resumirProblemas(problemas)}`);
  return { ok: true };
}

/** Un lote armado o exportado admite cambios; uno cerrado o anulado ya es historia. */
export function loteAdmiteCambios(estado: EstadoDeLote): ReglaDePago {
  if (estado === 'armado' || estado === 'exportado') return { ok: true };
  return rechazadaDePago('conflicto', `Ese lote está ${nombreDeEstadoDeLote(estado)}: ya no admite cambios.`);
}

/** Sacar un pago: el lote admite cambios y el pago está en ese lote, sin pagar. */
export function puedeSacarseDelLote(lote: { id: string; estado: EstadoDeLote }, pago: { codigo: string; estado: EstadoDePago; loteId: string | null }): ReglaDePago {
  const admite = loteAdmiteCambios(lote.estado);
  if (!admite.ok) return admite;
  if (pago.loteId !== lote.id) return rechazadaDePago('conflicto', `${pago.codigo} no está en este lote.`);
  if (pago.estado === 'pagado') return rechazadaDePago('conflicto', `${pago.codigo} ya está pagado: no se saca del lote.`);
  return puedePasar(pago.estado, 'aprobado');
}

/** Anular un lote solo si ninguno de sus pagos está pagado; los demás vuelven a aprobado. */
export function puedeAnularseElLote(estado: EstadoDeLote, pagados: number): ReglaDePago {
  const admite = loteAdmiteCambios(estado);
  if (!admite.ok) return admite;
  if (pagados > 0) {
    return rechazadaDePago('conflicto', `${pagados === 1 ? 'Un pago de este lote ya está pagado' : `${pagados} pagos de este lote ya están pagados`}: el lote no se anula. Marca los demás como fallidos o sácalos del lote.`);
  }
  return { ok: true };
}

export type DatosParaPagar = {
  lote: { id: string; estado: EstadoDeLote };
  pago: { codigo: string; estado: EstadoDePago; loteId: string | null; aprobadores: readonly string[] };
  pagador: string;
  unSoloUsuario: boolean;
};

/**
 * Marcar pagado: el pago está en un lote que admite cambios, y quien lo paga no es quien lo aprobó (D5), salvo el modo de un
 * solo usuario.
 */
export function puedeMarcarsePagado(d: DatosParaPagar): ReglaDePago {
  const admite = loteAdmiteCambios(d.lote.estado);
  if (!admite.ok) return admite;
  if (d.pago.estado !== 'en_lote' || d.pago.loteId !== d.lote.id) return rechazadaDePago('conflicto', `${d.pago.codigo} está ${nombreDeEstadoDePago(d.pago.estado)}: solo se marca pagado un pago que está en un lote.`);
  if (!d.unSoloUsuario && d.pago.aprobadores.includes(d.pagador)) {
    return rechazadaDePago('sin_permiso', 'No puedes marcar como pagado un pago que aprobaste tú: lo paga otra persona. (En el modo de un solo usuario sí puedes.)');
  }
  return { ok: true };
}

/** Un pago fallido sale del lote y vuelve a pendiente. */
export function puedeMarcarseFallido(lote: { estado: EstadoDeLote }, pago: { codigo: string; estado: EstadoDePago }): ReglaDePago {
  const admite = loteAdmiteCambios(lote.estado);
  if (!admite.ok) return admite;
  if (pago.estado !== 'en_lote') return rechazadaDePago('conflicto', `${pago.codigo} está ${nombreDeEstadoDePago(pago.estado)}: solo falla un pago que está en un lote.`);
  return { ok: true };
}

export type RevisionDeLote = 'seguir' | 'cerrar' | 'anular';

/**
 * Qué pasa con un lote cuando un pago sale de él o se paga: mientras queden pagos en lote, sigue. Sin pagos en lote, si hay
 * pagados se cierra; si se quedó vacío (todos sacados o fallidos), se anula solo.
 */
export function revisarLoteTrasCambio(enLote: number, pagados: number): RevisionDeLote {
  if (enLote > 0) return 'seguir';
  return pagados > 0 ? 'cerrar' : 'anular';
}
