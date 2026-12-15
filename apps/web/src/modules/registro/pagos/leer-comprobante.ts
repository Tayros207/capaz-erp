import type { ArchivoDeComprobante } from '@capaz/shared';
import {
  elegirImagenDeComprobante, esDataUrlDeComprobante, MENSAJE_COMPROBANTE_NO_CABE, medidasDeComprobante, nombreDelArchivoDeComprobante, TIPO_PDF, validarArchivoDeComprobante,
} from './logica-comprobante.ts';

// Lectura del archivo en el navegador: una foto se decodifica, se reduce con canvas y se codifica hasta que quepa en 150 KB; un PDF
// se lee tal cual si ya cabe. Mismo método que el logo de la empresa (`core/ajustes/empresa/leer-logo.ts`), con otros intentos.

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
  const tipoFinal = /^data:([^;]+);/.exec(dataUrl)?.[1] ?? archivo.type;
  return { nombre: nombreDelArchivoDeComprobante(archivo.name, tipoFinal), dataUrl };
}
