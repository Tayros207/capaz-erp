import type { BancoDePago, FilaDeExportacion } from '@capaz/shared';

// El CSV de un lote de pagos para llevar al banco (D14). Puro. Ordenado por banco; las celdas se escapan y se protegen de la
// inyección de fórmulas: una hoja de cálculo ejecuta lo que empieza con `=`, `+`, `-` o `@` (y a veces con tabulación o
// retorno de carro), así que esas celdas llevan una comilla simple delante.

export const CABECERAS_DEL_CSV = ['proveedor', 'banco', 'tipo_de_numero', 'numero', 'titular', 'monto', 'moneda', 'concepto', 'codigo_del_pago'] as const;

const INICIOS_PELIGROSOS = /^[=+\-@\t\r]/;
const NECESITA_COMILLAS = /[",\r\n]|^\s|\s$/;
const SALTO = '\r\n';

/** `123456` céntimos → `1234.56` (sin pasar por decimales de coma flotante). */
export function montoComoDecimal(centimos: number): string {
  if (!Number.isSafeInteger(centimos) || centimos < 0) throw new RangeError(`El monto debe ser un entero de céntimos no negativo (llegó ${centimos}).`);
  const enteros = Math.floor(centimos / 100);
  return `${enteros}.${String(centimos % 100).padStart(2, '0')}`;
}

/** Antepone `'` a lo que una hoja de cálculo tomaría por fórmula. */
export const neutralizarFormula = (valor: string): string => (INICIOS_PELIGROSOS.test(valor) ? `'${valor}` : valor);

/** Una celda del CSV: sin fórmulas, y entre comillas (con las internas duplicadas) si lleva comas, comillas o saltos de línea. */
export function celdaDeCsv(valor: string): string {
  const seguro = neutralizarFormula(valor);
  return NECESITA_COMILLAS.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
}

/** Por banco, luego por proveedor y por código de pago: así quien paga hace todo un banco de una vez. */
export function ordenarPorBanco<T extends Pick<FilaDeExportacion, 'nombreDeBanco' | 'proveedor' | 'codigoDePago'>>(filas: readonly T[]): T[] {
  return [...filas].sort((a, b) => a.nombreDeBanco.localeCompare(b.nombreDeBanco, 'es') || a.proveedor.localeCompare(b.proveedor, 'es') || a.codigoDePago.localeCompare(b.codigoDePago));
}

export function armarCsv(filas: readonly FilaDeExportacion[]): string {
  const lineas = ordenarPorBanco(filas).map((f) =>
    [f.proveedor, f.nombreDeBanco, f.tipoNumero, f.numero, f.titular, montoComoDecimal(f.montoCentimos), f.moneda, f.concepto, f.codigoDePago].map(celdaDeCsv).join(','),
  );
  return [CABECERAS_DEL_CSV.join(','), ...lineas].join(SALTO) + SALTO;
}

/** Cuántos pagos y cuánto va a cada banco, en el orden del CSV. */
export function totalesPorBanco(filas: readonly FilaDeExportacion[]): Array<{ banco: BancoDePago; nombreDeBanco: string; cantidad: number; totalCentimos: number }> {
  const por = new Map<BancoDePago, { banco: BancoDePago; nombreDeBanco: string; cantidad: number; totalCentimos: number }>();
  for (const f of ordenarPorBanco(filas)) {
    const t = por.get(f.banco) ?? { banco: f.banco, nombreDeBanco: f.nombreDeBanco, cantidad: 0, totalCentimos: 0 };
    t.cantidad += 1;
    t.totalCentimos += f.montoCentimos;
    por.set(f.banco, t);
  }
  return [...por.values()];
}

export const nombreDeArchivoDeLote = (codigoDeLote: string): string => `${codigoDeLote.toLowerCase()}.csv`;
