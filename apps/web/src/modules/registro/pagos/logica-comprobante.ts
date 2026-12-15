import { FORMATO_DE_ARCHIVO_DE_COMPROBANTE, MAXIMO_DE_ARCHIVO_DE_COMPROBANTE, MAXIMO_DE_NOMBRE_DE_ARCHIVO } from '@capaz/shared';
import { dimensionesReducidas, MAXIMO_BYTES_ARCHIVO } from '../../../core/ajustes/empresa/logica-logo.ts';

// Lógica pura del archivo de un comprobante de pago: la foto se reduce en el navegador hasta que el `data:` quepa en 150 000
// caracteres (el mismo tope que el logo de la empresa, y la misma lógica de reducción); un PDF solo se acepta si ya cabe.
// Se prueba en `logica-comprobante.spec.ts`. El navegador (canvas, FileReader) vive en `leer-comprobante.ts`.

/** Más ancho que un logo: un voucher o una factura fotografiados tienen que poder leerse. */
export const ANCHO_MAXIMO_DE_COMPROBANTE = 1280;
export const TIPOS_DE_IMAGEN_DE_COMPROBANTE = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const TIPO_PDF = 'application/pdf';
/** El `accept` del selector de archivo: en el celular ofrece la cámara y la galería. */
export const ACEPTA_COMPROBANTE = 'image/png,image/jpeg,image/webp,application/pdf';

export type TipoDeImagenDeComprobante = (typeof TIPOS_DE_IMAGEN_DE_COMPROBANTE)[number];
export type IntentoDeComprobante = { tipo: 'image/webp' | 'image/jpeg'; calidad: number; escala: number };

/** De más a menos fiel. Una foto en PNG casi nunca cabe: se codifica en WebP y, si el navegador no lo hace, en JPEG. */
export const INTENTOS_DE_COMPROBANTE: readonly IntentoDeComprobante[] = [
  { tipo: 'image/webp', calidad: 0.8, escala: 1 },
  { tipo: 'image/jpeg', calidad: 0.8, escala: 1 },
  { tipo: 'image/webp', calidad: 0.65, escala: 1 },
  { tipo: 'image/jpeg', calidad: 0.65, escala: 1 },
  { tipo: 'image/webp', calidad: 0.6, escala: 0.75 },
  { tipo: 'image/jpeg', calidad: 0.6, escala: 0.75 },
  { tipo: 'image/webp', calidad: 0.5, escala: 0.6 },
  { tipo: 'image/jpeg', calidad: 0.5, escala: 0.6 },
  { tipo: 'image/jpeg', calidad: 0.45, escala: 0.45 },
  { tipo: 'image/jpeg', calidad: 0.4, escala: 0.35 },
];

export const MENSAJE_COMPROBANTE_NO_CABE = 'No logramos reducir la foto a 150 KB. Toma otra más cercana o con menos fondo, o escribe solo el número de operación.';

/** Largo de un `data:` con ese archivo: el prefijo más el base 64 (cuatro caracteres por cada tres bytes). */
export const caracteresDeDataUrl = (bytes: number, tipo: string): number => `data:${tipo};base64,`.length + Math.ceil(bytes / 3) * 4;

/** Un PDF no se reduce: solo entra si ya cabe. */
export const pdfCabe = (bytes: number): boolean => caracteresDeDataUrl(bytes, TIPO_PDF) <= MAXIMO_DE_ARCHIVO_DE_COMPROBANTE;

/** Mensaje si el archivo elegido no sirve, o nulo. */
export function validarArchivoDeComprobante(archivo: { type: string; size: number }): string | null {
  const imagen = (TIPOS_DE_IMAGEN_DE_COMPROBANTE as readonly string[]).includes(archivo.type);
  if (!imagen && archivo.type !== TIPO_PDF) return 'El comprobante debe ser una foto (PNG, JPEG o WebP) o un PDF.';
  if (archivo.size === 0) return 'El archivo está vacío.';
  if (imagen && archivo.size > MAXIMO_BYTES_ARCHIVO) return 'La foto pesa demasiado: elige una de menos de 8 MB.';
  if (!imagen && !pdfCabe(archivo.size)) return 'El PDF pesa demasiado: el máximo es de unos 110 KB. Toma una foto del comprobante o usa un PDF más corto.';
  return null;
}

/** Medidas de la foto reducida al ancho de un comprobante, sin agrandar nunca. */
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

/** El nombre del archivo con la extensión del formato en que quedó (una foto recomprimida cambia de formato), sin pasar el máximo. */
export function nombreDelArchivoDeComprobante(original: string, tipoFinal: string): string {
  const extension = EXTENSION[tipoFinal] ?? 'bin';
  const base = original.replace(/\.[A-Za-z0-9]{1,5}$/, '').replace(/[\\/:*?"<>|]/g, '-').trim() || 'comprobante';
  const recortada = base.slice(0, MAXIMO_DE_NOMBRE_DE_ARCHIVO - extension.length - 1);
  return `${recortada}.${extension}`;
}

/** El tipo y el contenido en base 64 de un `data:`, o nulo si no es uno de los formatos permitidos. */
export function partesDeDataUrl(dataUrl: string): { tipo: string; base64: string } | null {
  const m = /^data:([a-z/+-]+);base64,(.+)$/.exec(dataUrl);
  return m && FORMATO_DE_ARCHIVO_DE_COMPROBANTE.test(dataUrl) ? { tipo: m[1]!, base64: m[2]! } : null;
}

/** Los bytes de un contenido en base 64. */
export function bytesDeBase64(base64: string): Uint8Array<ArrayBuffer> {
  const texto = atob(base64);
  const bytes = new Uint8Array(texto.length);
  for (let i = 0; i < texto.length; i += 1) bytes[i] = texto.charCodeAt(i);
  return bytes;
}

/** Lo que pesa el archivo de un `data:`, para decírselo a la persona («85 KB»). */
export function tamanoLegible(caracteresDelDataUrl: number): string {
  const bytes = Math.round((caracteresDelDataUrl * 3) / 4);
  return bytes < 1024 ? `${bytes} B` : `${Math.round(bytes / 1024)} KB`;
}
