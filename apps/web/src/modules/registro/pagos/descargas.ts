import { bytesDeBase64, partesDeDataUrl } from './logica-comprobante.ts';
import { nombreSeguroDeArchivo } from './logica-lotes.ts';

// Lo que toca el navegador al entregar un archivo: bajar el CSV de un lote y abrir un PDF de comprobante.

function descargar(blob: Blob, nombre: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Baja el CSV tal como lo armó el servidor (UTF-8, sin marca de orden de bytes), con el nombre que dio el servidor. */
export function descargarCsv(archivo: { nombre: string; contenido: string }): void {
  descargar(new Blob([archivo.contenido], { type: 'text/csv;charset=utf-8' }), nombreSeguroDeArchivo(archivo.nombre));
}

/** Abre un comprobante PDF en otra pestaña (un `data:` no se abre directo: los navegadores lo bloquean). Devuelve si se pudo. */
export function abrirComprobante(dataUrl: string): boolean {
  const partes = partesDeDataUrl(dataUrl);
  if (!partes) return false;
  const url = URL.createObjectURL(new Blob([bytesDeBase64(partes.base64)], { type: partes.tipo }));
  const ventana = window.open(url, '_blank', 'noopener,noreferrer');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return ventana !== null;
}
