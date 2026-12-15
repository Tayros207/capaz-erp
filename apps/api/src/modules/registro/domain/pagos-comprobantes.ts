import { FORMATO_DE_ARCHIVO_DE_COMPROBANTE, MAXIMO_DE_ARCHIVO_DE_COMPROBANTE } from '@capaz/shared';
import { nombreDeEstadoDePago, type EstadoDePago } from './pagos-estados.js';
import { rechazadaDePago, type ReglaDePago } from './regla.js';

// Comprobantes de un pago (factura y comprobante de pago). El archivo viaja como `data:` y se revisa por dentro: el tipo que
// dice el prefijo debe coincidir con los primeros bytes del archivo (no basta con que se llame `.png`). Puro.

export type TipoDeArchivo = 'image/png' | 'image/jpeg' | 'image/webp' | 'application/pdf';

const FIRMAS: ReadonlyArray<{ tipo: TipoDeArchivo; coincide: (b: Buffer) => boolean }> = [
  { tipo: 'image/png', coincide: (b) => b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { tipo: 'image/jpeg', coincide: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { tipo: 'image/webp', coincide: (b) => b.length >= 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
  { tipo: 'application/pdf', coincide: (b) => b.length >= 5 && b.subarray(0, 5).toString('latin1') === '%PDF-' },
];

/** Un pago anulado o rechazado ya no recibe comprobantes. */
export function admiteComprobantes(estado: EstadoDePago): ReglaDePago {
  if (estado === 'anulado' || estado === 'rechazado') return rechazadaDePago('conflicto', `Un pago ${nombreDeEstadoDePago(estado)} no recibe comprobantes.`);
  return { ok: true };
}

/**
 * Comprueba el archivo completo: formato, tamaño y que su contenido sea de verdad del tipo que declara. Devuelve el tipo.
 * Las mismas reglas del esquema de `@capaz/shared` y de la tabla, más la firma de los primeros bytes.
 */
export function revisarArchivoDeComprobante(dataUrl: string): ReglaDePago<{ tipo: TipoDeArchivo }> {
  if (dataUrl.length > MAXIMO_DE_ARCHIVO_DE_COMPROBANTE) return rechazadaDePago('argumentos_invalidos', 'El archivo es demasiado grande: hasta 150 000 caracteres.');
  if (!FORMATO_DE_ARCHIVO_DE_COMPROBANTE.test(dataUrl)) return rechazadaDePago('argumentos_invalidos', 'El archivo debe ser PNG, JPEG, WebP o PDF en formato data:…;base64,…');
  const coma = dataUrl.indexOf(',');
  const declarado = dataUrl.slice('data:'.length, dataUrl.indexOf(';')) as TipoDeArchivo;
  const bytes = Buffer.from(dataUrl.slice(coma + 1), 'base64');
  const real = FIRMAS.find((f) => f.coincide(bytes));
  if (!real || real.tipo !== declarado) return rechazadaDePago('argumentos_invalidos', `El contenido del archivo no es un ${declarado.replace('application/', '').replace('image/', '').toUpperCase()} válido.`);
  return { ok: true, tipo: declarado };
}
