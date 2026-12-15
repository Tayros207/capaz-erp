import type { PagoOmitidoDto, PagoDto } from '@capaz/shared';

// Qué le decimos a la persona después de aprobar o rechazar varios pagos a la vez: cuántos cambiaron, cuántos quedaron con una
// sola de dos aprobaciones y cuáles se omitieron con su razón. Puro: se prueba en `logica-aprobacion.spec.ts`.

export type ResultadoDeLote = { pagos: ReadonlyArray<Pick<PagoDto, 'id' | 'estado' | 'codigo'>>; omitidos: readonly PagoOmitidoDto[] };

export type InterpretacionDeResultado = {
  /** El aviso corto que sale en pantalla. */
  mensaje: string;
  tono: 'exito' | 'aviso' | 'error';
  /** Los pagos que no pasaron, ya redactados una línea por pago. Vacío si todos pasaron. */
  lineasDeOmitidos: string[];
};

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** «PAG-2026-0007: razón». Sin código, solo la razón. */
export const lineaDeOmitido = (o: Pick<PagoOmitidoDto, 'codigo' | 'mensaje'>): string => (o.codigo ? `${o.codigo}: ${o.mensaje}` : o.mensaje);

/**
 * Aprobar: los que quedan «aprobado» pasaron; los que siguen «pendiente» con su primera aprobación esperan a otra persona.
 * Rechazar: todos los que vuelven en `pagos` quedaron rechazados.
 */
export function interpretarResultadoDeLote(accion: 'aprobar' | 'rechazar', r: ResultadoDeLote): InterpretacionDeResultado {
  const lineasDeOmitidos = r.omitidos.map(lineaDeOmitido);
  const cambiaron = r.pagos.length;
  const faltaOtra = accion === 'aprobar' ? r.pagos.filter((p) => p.estado === 'pendiente').length : 0;
  const hechos = cambiaron - faltaOtra;
  const partes: string[] = [];
  if (hechos > 0) partes.push(`${plural(hechos, accion === 'aprobar' ? 'pago aprobado' : 'pago rechazado', accion === 'aprobar' ? 'pagos aprobados' : 'pagos rechazados')}`);
  if (faltaOtra > 0) partes.push(`${plural(faltaOtra, 'pago con su primera aprobación', 'pagos con su primera aprobación')}: falta la de otra persona`);
  if (r.omitidos.length > 0) partes.push(`${plural(r.omitidos.length, 'pago no cambió', 'pagos no cambiaron')}`);
  if (cambiaron === 0) return { mensaje: `No se ${accion === 'aprobar' ? 'aprobó' : 'rechazó'} ningún pago.`, tono: 'error', lineasDeOmitidos };
  return { mensaje: `${partes.join(' · ')}.`, tono: r.omitidos.length > 0 || faltaOtra > 0 ? 'aviso' : 'exito', lineasDeOmitidos };
}
