import { describe, expect, it } from 'vitest';
import { MAXIMO_DE_ARCHIVO_DE_COMPROBANTE } from '@capaz/shared';
import {
  bytesDeBase64, caracteresDeDataUrl, elegirImagenDeComprobante, esDataUrlDeComprobante, INTENTOS_DE_COMPROBANTE, medidasDeComprobante, nombreDelArchivoDeComprobante, partesDeDataUrl, pdfCabe,
  tamanoLegible, validarArchivoDeComprobante,
} from './logica-comprobante.ts';

const dataUrl = (tipo: string, caracteresDeBase64: number) => `data:${tipo};base64,${'A'.repeat(caracteresDeBase64)}`;

describe('validarArchivoDeComprobante', () => {
  it('acepta foto o PDF y rechaza lo demás (SVG, HEIC, Word)', () => {
    expect(validarArchivoDeComprobante({ type: 'image/jpeg', size: 3_000_000 })).toBeNull();
    expect(validarArchivoDeComprobante({ type: 'application/pdf', size: 50_000 })).toBeNull();
    expect(validarArchivoDeComprobante({ type: 'image/svg+xml', size: 100 })).toMatch(/foto|PDF/);
    expect(validarArchivoDeComprobante({ type: 'image/heic', size: 100 })).toMatch(/PNG, JPEG o WebP/);
  });
  it('rechaza vacíos, fotos de más de 8 MB y PDF que no caben', () => {
    expect(validarArchivoDeComprobante({ type: 'image/png', size: 0 })).toMatch(/vacío/);
    expect(validarArchivoDeComprobante({ type: 'image/png', size: 9 * 1024 * 1024 })).toMatch(/8 MB/);
    expect(validarArchivoDeComprobante({ type: 'application/pdf', size: 200_000 })).toMatch(/PDF pesa demasiado/);
  });
  it('un PDF cabe mientras su data: no pase 150 000 caracteres', () => {
    expect(pdfCabe(100_000)).toBe(true);
    expect(pdfCabe(113_000)).toBe(false);
    expect(caracteresDeDataUrl(3, 'application/pdf')).toBe('data:application/pdf;base64,'.length + 4);
  });
});

describe('elegirImagenDeComprobante', () => {
  it('toma el primer intento que da un data: aceptable del tipo pedido', () => {
    const llamadas: string[] = [];
    const url = elegirImagenDeComprobante((i) => {
      llamadas.push(`${i.tipo}@${i.escala}`);
      return i.escala === 1 && i.calidad === 0.65 && i.tipo === 'image/jpeg' ? dataUrl('image/jpeg', 1000) : dataUrl(i.tipo, MAXIMO_DE_ARCHIVO_DE_COMPROBANTE);
    });
    expect(url).toBe(dataUrl('image/jpeg', 1000));
    expect(llamadas).toHaveLength(4);
  });
  it('si el navegador no sabe WebP y devuelve PNG, salta ese intento', () => {
    const url = elegirImagenDeComprobante((i) => (i.tipo === 'image/webp' ? dataUrl('image/png', 400) : dataUrl('image/jpeg', 400)));
    expect(url).toBe(dataUrl('image/jpeg', 400));
  });
  it('si nada cabe, devuelve nulo', () => {
    expect(elegirImagenDeComprobante((i) => dataUrl(i.tipo, MAXIMO_DE_ARCHIVO_DE_COMPROBANTE))).toBeNull();
    expect(INTENTOS_DE_COMPROBANTE.at(-1)!.escala).toBeLessThan(0.5);
  });
});

describe('medidas y nombres', () => {
  it('reduce al ancho de un comprobante y nunca agranda', () => {
    expect(medidasDeComprobante(4000, 3000)).toEqual({ ancho: 1280, alto: 960 });
    expect(medidasDeComprobante(800, 600)).toEqual({ ancho: 800, alto: 600 });
  });
  it('cambia la extensión al formato final y limpia el nombre', () => {
    expect(nombreDelArchivoDeComprobante('IMG_2041.PNG', 'image/webp')).toBe('IMG_2041.webp');
    expect(nombreDelArchivoDeComprobante('voucher final.jpeg', 'image/jpeg')).toBe('voucher final.jpg');
    expect(nombreDelArchivoDeComprobante('a/b:c.pdf', 'application/pdf')).toBe('a-b-c.pdf');
    expect(nombreDelArchivoDeComprobante('', 'image/jpeg')).toBe('comprobante.jpg');
    expect(nombreDelArchivoDeComprobante(`${'x'.repeat(300)}.jpg`, 'image/jpeg').length).toBeLessThanOrEqual(120);
  });
});

describe('data: de un comprobante', () => {
  it('reconoce lo que el servidor aceptaría y descarta SVG, direcciones y base 64 mal formado', () => {
    expect(esDataUrlDeComprobante(dataUrl('image/jpeg', 8))).toBe(true);
    expect(esDataUrlDeComprobante(dataUrl('application/pdf', 8))).toBe(true);
    expect(esDataUrlDeComprobante(dataUrl('image/svg+xml', 8))).toBe(false);
    expect(esDataUrlDeComprobante(dataUrl('image/jpeg', 7))).toBe(false);
    expect(esDataUrlDeComprobante('https://sitio.com/x.png')).toBe(false);
  });
  it('separa el tipo del contenido y decodifica los bytes', () => {
    expect(partesDeDataUrl('data:image/png;base64,SG9sYQ==')).toEqual({ tipo: 'image/png', base64: 'SG9sYQ==' });
    expect(partesDeDataUrl('data:text/html;base64,SG9sYQ==')).toBeNull();
    expect([...bytesDeBase64('SG9sYQ==')]).toEqual([72, 111, 108, 97]);
  });
  it('dice cuánto pesa', () => {
    expect(tamanoLegible(400)).toBe('300 B');
    expect(tamanoLegible(120_000)).toBe('88 KB');
  });
});
