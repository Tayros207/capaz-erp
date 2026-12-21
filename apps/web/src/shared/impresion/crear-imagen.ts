import { toBlob } from 'html-to-image';
import { escalaDeImagen } from './logica-imagen.ts';

export type ImagenDeLaHoja = { blob: Blob; altoPx: number };

const enCurso = new WeakMap<HTMLElement, Promise<ImagenDeLaHoja>>();

async function dibujar(hoja: HTMLElement): Promise<ImagenDeLaHoja> {
  await document.fonts?.ready;
  // El alto mínimo es el del papel: en una imagen dejaría media hoja en blanco. Se quita solo mientras se dibuja.
  hoja.style.minHeight = '0';
  hoja.style.boxShadow = 'none';
  // Sin el achique de «una sola hoja»: con `zoom`, el ancho medido no es el que se dibuja y la letra saldría diminuta en un lienzo con blanco. La imagen no tiene papel que respetar.
  const ajusteAnterior = hoja.style.getPropertyValue('--ajuste');
  hoja.style.setProperty('--ajuste', '1');
  // Los grises finos se pasan a tinta, como en el papel: así la letra chica no se ve pálida en el celular.
  hoja.classList.add('hoja-para-imagen');
  try {
    const ancho = hoja.offsetWidth;
    const alto = hoja.offsetHeight;
    const blob = await toBlob(hoja, { width: ancho, height: alto, pixelRatio: escalaDeImagen(ancho, alto), backgroundColor: '#ffffff', style: { margin: '0' } });
    if (!blob) throw new Error('El navegador no devolvió la imagen');
    return { blob, altoPx: alto };
  } finally {
    hoja.style.removeProperty('min-height');
    hoja.style.removeProperty('box-shadow');
    hoja.classList.remove('hoja-para-imagen');
    if (ajusteAnterior) hoja.style.setProperty('--ajuste', ajusteAnterior);
    else hoja.style.removeProperty('--ajuste');
  }
}

/** Dibuja como PNG la hoja que está en pantalla. Dos pedidos a la vez comparten el mismo dibujo. */
export function crearImagenDeLaHoja(): Promise<ImagenDeLaHoja> {
  const hoja = document.querySelector<HTMLElement>('.hoja-imprimible');
  if (!hoja) return Promise.reject(new Error('No hay un documento en pantalla'));
  const pendiente = enCurso.get(hoja) ?? dibujar(hoja).finally(() => enCurso.delete(hoja));
  enCurso.set(hoja, pendiente);
  return pendiente;
}

export function loQueSePuede(archivo: File): { compartir: boolean; copiar: boolean } {
  return {
    compartir: typeof navigator.canShare === 'function' && navigator.canShare({ files: [archivo] }),
    copiar: typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function',
  };
}

/** Abre el menú de compartir del equipo. Devuelve `false` si la persona lo cerró sin elegir. */
export async function compartirImagen(archivo: File): Promise<boolean> {
  try {
    await navigator.share({ files: [archivo] });
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return false;
    throw error;
  }
}

export function copiarImagen(archivo: File): Promise<void> {
  return navigator.clipboard.write([new ClipboardItem({ 'image/png': archivo })]);
}

export function descargarImagen(url: string, nombre: string): void {
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
}
