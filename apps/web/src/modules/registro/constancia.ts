import type { ConstanciaDto } from '@capaz/shared';
import { formatearSoles } from '../../shared/formato/soles.ts';
import type { FilaDeTotal } from '../../shared/impresion/logica-impresion.ts';
import { ETIQUETA_DE_MEDIO, diaEnZona, formatearDia } from './logica.ts';

// Lógica pura de la constancia de cancelación: qué dice el documento a partir de la foto que guardó el servidor.

export const AVISO_DE_CONSTANCIA = 'Constancia de pago, no es comprobante de pago electrónico';

export const diaDeInstante = (instante: string): string => formatearDia(diaEnZona(new Date(instante)));

/** Lo que de verdad cuesta el trabajo: si el total se rebajó por debajo de lo pagado, el resto queda a favor del cliente. */
export const totalDelTrabajo = (c: ConstanciaDto): number => c.totalCentimos - c.aFavorCentimos;

export const totalPagado = (c: ConstanciaDto): number => c.pagos.reduce((s, p) => s + p.montoCentimos, 0);

export function declaracionDeConstancia(c: ConstanciaDto): string {
  if (c.estado === 'anulada') {
    const cuando = c.anuladaEn ? ` el ${diaDeInstante(c.anuladaEn)}` : '';
    return `Esta constancia fue anulada${cuando}. ${c.motivoAnulacion ?? 'Sin motivo anotado'}. No acredita ningún pago.`;
  }
  const documento = c.clienteDocumento ? ` (${c.clienteDocumento})` : '';
  return `Se deja constancia de que ${c.clienteNombre}${documento} ha cancelado en su totalidad «${c.concepto}», por un total de ${formatearSoles(totalDelTrabajo(c))}. A la fecha de emisión no registra saldo pendiente por este trabajo.`;
}

export const filasDePagos = (c: ConstanciaDto) =>
  c.pagos.map((p) => ({ fecha: formatearDia(p.fecha), codigo: p.codigo, medio: ETIQUETA_DE_MEDIO[p.medio], monto: p.montoCentimos }));

/** Si el total cambió, se ve: el original y la diferencia van antes del total del trabajo. */
export function totalesDeConstancia(c: ConstanciaDto): FilaDeTotal[] {
  const trabajo = totalDelTrabajo(c);
  const cambio = trabajo - c.totalOriginalCentimos;
  const filas: FilaDeTotal[] = [];
  if (cambio !== 0) {
    filas.push({ etiqueta: 'Total original', valor: formatearSoles(c.totalOriginalCentimos) });
    filas.push({ etiqueta: cambio < 0 ? 'Rebaja' : 'Aumento', valor: formatearSoles(Math.abs(cambio)) });
  }
  filas.push({ etiqueta: 'Total del trabajo', valor: formatearSoles(trabajo) });
  filas.push({ etiqueta: 'Total pagado', valor: formatearSoles(totalPagado(c)), destacado: true });
  // Anulada queda como registro de lo que decía: ya no puede afirmar que no hay saldo.
  if (c.estado === 'anulada') return filas;
  filas.push({ etiqueta: 'Saldo pendiente', valor: formatearSoles(0), destacado: true });
  if (c.aFavorCentimos > 0) filas.push({ etiqueta: 'A favor del cliente', valor: formatearSoles(c.aFavorCentimos) });
  return filas;
}

export const cambiosDelTotal = (c: ConstanciaDto): string[] => c.ajustes.map((a) => `${diaDeInstante(a.fecha)}: ${a.motivo}`);

export const mensajeDeConstancia = (c: ConstanciaDto): string =>
  `Hola ${c.clienteNombre}, «${c.concepto}» está cancelado en su totalidad. Te enviamos tu constancia ${c.codigo}.`;
