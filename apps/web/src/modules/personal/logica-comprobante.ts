import { FORMATO_DE_ARCHIVO_DE_COMPROBANTE, MAXIMO_DE_ARCHIVO_DE_COMPROBANTE, MAXIMO_DE_NOMBRE_DE_ARCHIVO } from '@capaz/shared';
import { dimensionesReducidas, MAXIMO_BYTES_ARCHIVO } from '../../core/ajustes/empresa/logica-logo.ts';

// Lógica pura del comprobante de un pago al personal (la captura del Yape, el voucher): la foto se reduce en el navegador
// hasta que el `data:` quepa en 150 000 caracteres; un PDF solo entra si ya cabe. Mismo método que el logo de la empresa
// (`core/ajustes/empresa/logica-logo.ts`). El navegador (canvas, FileReader) vive en `leer-comprobante.ts`.

export const ANCHO_MAXIMO_DE_COMPROBANTE = 1280;
export const TIPO_PDF = 'application/pdf';
const TIPOS_DE_IMAGEN: readonly string[] = ['image/png', 'image/jpeg', 'image/webp'];
/** El `accept` del selector: en el celular ofrece la cámara y la galería. */
export const ACEPTA_COMPROBANTE = 'image/png,image/jpeg,image/webp,application/pdf';

export type IntentoDeComprobante = { tipo: 'image/webp' | 'image/jpeg'; calidad: number; escala: number };

/** De más a menos fiel: WebP y, si el navegador no lo codifica, JPEG; cada vez más comprimido y más chico. */
export const INTENTOS_DE_COMPROBANTE: readonly IntentoDeComprobante[] = [0.8, 0.65].flatMap((calidad): IntentoDeComprobante[] => [{ tipo: 'image/webp', calidad, escala: 1 }, { tipo: 'image/jpeg', calidad, escala: 1 }]).concat([
  { tipo: 'image/webp', calidad: 0.6, escala: 0.75 },
  { tipo: 'image/jpeg', calidad: 0.6, escala: 0.75 },
  { tipo: 'image/webp', calidad: 0.5, escala: 0.6 },
  { tipo: 'image/jpeg', calidad: 0.5, escala: 0.6 },
  { tipo: 'image/jpeg', calidad: 0.45, escala: 0.45 },
  { tipo: 'image/jpeg', calidad: 0.4, escala: 0.35 },
]);

export const MENSAJE_COMPROBANTE_NO_CABE = 'No logramos reducir la foto lo suficiente. Toma otra más cercana o con menos fondo.';

const caracteresDeDataUrl = (bytes: number, tipo: string): number => `data:${tipo};base64,`.length + Math.ceil(bytes / 3) * 4;

/** Mensaje si el archivo elegido no sirve, o nulo. */
export function validarArchivoDeComprobante(archivo: { type: string; size: number }): string | null {
  const imagen = TIPOS_DE_IMAGEN.includes(archivo.type);
  if (!imagen && archivo.type !== TIPO_PDF) return 'El comprobante debe ser una foto (PNG, JPEG o WebP) o un PDF.';
  if (archivo.size === 0) return 'El archivo está vacío.';
  if (imagen && archivo.size > MAXIMO_BYTES_ARCHIVO) return 'La foto pesa demasiado: elige una de menos de 8 MB.';
  if (!imagen && caracteresDeDataUrl(archivo.size, TIPO_PDF) > MAXIMO_DE_ARCHIVO_DE_COMPROBANTE) return 'El PDF pesa demasiado (máximo unos 110 KB). Mejor toma una foto del comprobante.';
  return null;
}

export const medidasDeComprobante = (ancho: number, alto: number) => dimensionesReducidas(ancho, alto, ANCHO_MAXIMO_DE_COMPROBANTE);

/** Un `data:` que el servidor aceptará: formato permitido, base 64 bien formado y dentro del tope. */
export function esDataUrlDeComprobante(valor: string): boolean {
  return valor.length <= MAXIMO_DE_ARCHIVO_DE_COMPROBANTE && FORMATO_DE_ARCHIVO_DE_COMPROBANTE.test(valor) && (valor.length - valor.indexOf(',') - 1) % 4 === 0;
}

/** Recorre los intentos hasta que uno produzca un `data:` del tipo pedido que el servidor acepte. `codificar` lo pone el navegador. */
export function elegirImagenDeComprobante(codificar: (intento: IntentoDeComprobante) => string | null): string | null {
  for (const intento of INTENTOS_DE_COMPROBANTE) {
    const url = codificar(intento);
    // Un navegador sin WebP devuelve PNG: ese resultado no es del tipo pedido y se salta.
    if (url && url.startsWith(`data:${intento.tipo};base64,`) && esDataUrlDeComprobante(url)) return url;
  }
  return null;
}

const EXTENSION: Readonly<Record<string, string>> = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', [TIPO_PDF]: 'pdf' };

/** El tipo de un `data:` permitido, o nulo. */
export const tipoDeDataUrl = (dataUrl: string): string | null => (FORMATO_DE_ARCHIVO_DE_COMPROBANTE.test(dataUrl) ? (/^data:([a-z/+-]+);base64,/.exec(dataUrl)?.[1] ?? null) : null);

/** El nombre con la extensión del formato en que quedó (una foto recomprimida cambia de formato), sin pasar el máximo. */
export function nombreDelComprobante(original: string, tipoFinal: string): string {
  const extension = EXTENSION[tipoFinal] ?? 'bin';
  const base = original.replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[\\/:*?"<>|]/g, '-').trim() || 'comprobante';
  return `${base.slice(0, MAXIMO_DE_NOMBRE_DE_ARCHIVO - extension.length - 1)}.${extension}`;
}

/** Los bytes del contenido de un `data:` permitido (para abrir un PDF en otra pestaña), o nulo. */
export function bytesDeDataUrl(dataUrl: string): { tipo: string; bytes: Uint8Array<ArrayBuffer> } | null {
  const tipo = tipoDeDataUrl(dataUrl);
  if (!tipo) return null;
  const texto = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  const bytes = new Uint8Array(texto.length);
  for (let i = 0; i < texto.length; i += 1) bytes[i] = texto.charCodeAt(i);
  return { tipo, bytes };
}
