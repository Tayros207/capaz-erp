// CSV para abrir en Excel: con BOM (tildes), finales `\r\n` y celdas protegidas contra fórmulas, igual que el que
// escribe el servidor al exportar clientes y productos.

const NUMERO = /^-?\d+(\.\d+)?$/;
/** Una celda que empieza por `= + - @` (o tabulador / retorno) se leería como fórmula: se prefija con `'`. */
const proteger = (v: string): string => (!NUMERO.test(v) && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

function celda(valor: string): string {
  const v = proteger(valor);
  return /[",\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v;
}

export const aCsv = (filas: readonly (readonly string[])[]): string => `﻿${filas.map((f) => f.map(celda).join(',')).join('\r\n')}\r\n`;

/** Céntimos como número con dos decimales y punto, para que la hoja lo sume. */
export const aSolesDeHoja = (centimos: number): string => (centimos / 100).toFixed(2);

export function descargarArchivoCsv(nombre: string, contenido: string): void {
  const url = URL.createObjectURL(new Blob([contenido], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
