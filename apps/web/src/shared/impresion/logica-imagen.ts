/** Alto de una hoja A4 en píxeles de pantalla (297 mm). */
export const ALTO_A4_PX = 1123;

const ANCHO_MINIMO_DE_SALIDA_PX = 1200;
// Al triple como mínimo: WhatsApp y otras apps recomprimen la imagen y la letra chica (7-8 pt) pierde filo con menos.
const ESCALA_MINIMA = 3;
// Los celulares no crean imágenes más grandes que esto (área o lado del lienzo).
const AREA_MAXIMA_PX = 16_000_000;
const LADO_MAXIMO_PX = 16_000;

export function nombreDeImagen(titulo: string): string {
  return `${titulo.trim() || 'Documento'}.png`;
}

/** Cuánto agrandar la hoja al dibujarla: al triple como mínimo, y menos si el documento es tan largo que no se podría crear. */
export function escalaDeImagen(anchoPx: number, altoPx: number): number {
  const deseada = Math.max(ESCALA_MINIMA, ANCHO_MINIMO_DE_SALIDA_PX / anchoPx);
  return Math.min(deseada, Math.sqrt(AREA_MAXIMA_PX / (anchoPx * altoPx)), LADO_MAXIMO_PX / altoPx);
}

/** Pasa de una hoja: en el celular se lee peor que el PDF. El margen absorbe el redondeo de los milímetros. */
export function esImagenLarga(altoPx: number): boolean {
  return altoPx > ALTO_A4_PX * 1.02;
}

export type ClaveDeAccion = 'compartir' | 'copiar' | 'descargar';
export type AccionDeImagen = { clave: ClaveDeAccion; etiqueta: string };

const ETIQUETAS: Record<ClaveDeAccion, string> = { compartir: 'Compartir', copiar: 'Copiar imagen', descargar: 'Descargar' };

/** Lo que se puede hacer con la imagen en este navegador; la primera es la recomendada. */
export function accionesDeImagen(puede: { compartir: boolean; copiar: boolean }): AccionDeImagen[] {
  const claves: ClaveDeAccion[] = ['descargar'];
  if (puede.copiar) claves.unshift('copiar');
  if (puede.compartir) claves.unshift('compartir');
  return claves.map((clave) => ({ clave, etiqueta: ETIQUETAS[clave] }));
}
