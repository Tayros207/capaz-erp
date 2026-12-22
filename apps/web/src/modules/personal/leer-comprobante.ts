import type { ArchivoDeComprobante } from '@capaz/shared';
import { bytesDeDataUrl, elegirImagenDeComprobante, esDataUrlDeComprobante, MENSAJE_COMPROBANTE_NO_CABE, medidasDeComprobante, nombreDelComprobante, TIPO_PDF, tipoDeDataUrl, validarArchivoDeComprobante } from './logica-comprobante.ts';

// Lo que toca el navegador: leer la foto o el PDF elegido y dejarlo listo para enviar, y abrir un PDF guardado.

function cargarImagen(archivo: File): Promise<HTMLImageElement> {
  return new Promise((resolver, rechazar) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolver(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      rechazar(new Error('No se pudo leer la foto. Prueba con otra o con un PDF.'));
    };
    img.src = url;
  });
}

function leerComoDataUrl(archivo: File): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => resolver(String(lector.result));
    lector.onerror = () => rechazar(new Error('No se pudo leer el archivo.'));
    lector.readAsDataURL(archivo);
  });
}

async function reducirFoto(archivo: File): Promise<string> {
  const img = await cargarImagen(archivo);
  const base = medidasDeComprobante(img.naturalWidth, img.naturalHeight);
  const lienzo = document.createElement('canvas');
  const url = elegirImagenDeComprobante(({ tipo, calidad, escala }) => {
    lienzo.width = Math.max(1, Math.round(base.ancho * escala));
    lienzo.height = Math.max(1, Math.round(base.alto * escala));
    const ctx = lienzo.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff'; // sin transparencia: el fondo de un PNG recortado no sale negro
    ctx.fillRect(0, 0, lienzo.width, lienzo.height);
    ctx.drawImage(img, 0, 0, lienzo.width, lienzo.height);
    return lienzo.toDataURL(tipo, calidad);
  });
  if (!url) throw new Error(MENSAJE_COMPROBANTE_NO_CABE);
  return url;
}

/** Devuelve el archivo listo para enviar (`{ nombre, dataUrl }`), o lanza un Error con un mensaje claro en español. */
export async function prepararComprobante(archivo: File): Promise<ArchivoDeComprobante> {
  const problema = validarArchivoDeComprobante(archivo);
  if (problema) throw new Error(problema);
  const dataUrl = archivo.type === TIPO_PDF ? await leerComoDataUrl(archivo) : await reducirFoto(archivo);
  if (!esDataUrlDeComprobante(dataUrl)) throw new Error('No pudimos preparar ese archivo. Prueba con otro.');
  return { nombre: nombreDelComprobante(archivo.name, tipoDeDataUrl(dataUrl) ?? archivo.type), dataUrl };
}

/** Abre un comprobante PDF en otra pestaña (un `data:` no se abre directo: los navegadores lo bloquean). Devuelve si se pudo. */
export function abrirPdf(dataUrl: string): boolean {
  const partes = bytesDeDataUrl(dataUrl);
  if (!partes) return false;
  const url = URL.createObjectURL(new Blob([partes.bytes], { type: partes.tipo }));
  const ventana = window.open(url, '_blank', 'noopener,noreferrer');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return ventana !== null;
}
