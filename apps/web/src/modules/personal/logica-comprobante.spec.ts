import { describe, expect, it } from 'vitest';
import { MAXIMO_DE_ARCHIVO_DE_COMPROBANTE, MAXIMO_DE_NOMBRE_DE_ARCHIVO } from '@capaz/shared';
import {
  bytesDeDataUrl, elegirImagenDeComprobante, esDataUrlDeComprobante, INTENTOS_DE_COMPROBANTE, medidasDeComprobante, nombreDelComprobante, tipoDeDataUrl, validarArchivoDeComprobante,
} from './logica-comprobante.ts';

const url = (tipo: string, caracteres: number) => `data:${tipo};base64,${'A'.repeat(caracteres)}`;

describe('el comprobante de un pago', () => {
  it('acepta fotos y PDF chicos; rechaza lo demás con un mensaje claro', () => {
    expect(validarArchivoDeComprobante({ type: 'image/jpeg', size: 3_000_000 })).toBeNull();
    expect(validarArchivoDeComprobante({ type: 'application/pdf', size: 90_000 })).toBeNull();
    expect(validarArchivoDeComprobante({ type: 'application/pdf', size: 200_000 })).toMatch(/PDF pesa demasiado/);
    expect(validarArchivoDeComprobante({ type: 'image/png', size: 0 })).toMatch(/vacío/);
    expect(validarArchivoDeComprobante({ type: 'image/png', size: 9_000_000 })).toMatch(/8 MB/);
    expect(validarArchivoDeComprobante({ type: 'image/gif', size: 100 })).toMatch(/foto/);
    expect(validarArchivoDeComprobante({ type: '', size: 100 })).toMatch(/foto/);
  });
  it('reduce el ancho a 1280 sin deformar', () => {
    expect(medidasDeComprobante(3000, 4000)).toEqual({ ancho: 1280, alto: 1707 });
    expect(medidasDeComprobante(800, 600)).toEqual({ ancho: 800, alto: 600 });
  });
  it('solo da por bueno un data: permitido, bien formado y dentro del tope', () => {
    expect(esDataUrlDeComprobante(url('image/webp', 400))).toBe(true);
    expect(esDataUrlDeComprobante(url('image/webp', 401))).toBe(false);
    expect(esDataUrlDeComprobante(url('image/gif', 400))).toBe(false);
    expect(esDataUrlDeComprobante(url('image/webp', MAXIMO_DE_ARCHIVO_DE_COMPROBANTE))).toBe(false);
    expect(esDataUrlDeComprobante('javascript:alert(1)')).toBe(false);
  });
  it('prueba cada vez más comprimido hasta que quepa, y se salta lo que no es del tipo pedido', () => {
    const pedidos: string[] = [];
    const elegido = elegirImagenDeComprobante((intento) => {
      pedidos.push(`${intento.tipo}@${intento.escala}`);
      // Un navegador sin WebP devuelve PNG; el JPEG a tamaño completo no cabe.
      if (intento.tipo === 'image/webp') return url('image/png', 400);
      return intento.escala === 1 ? url('image/jpeg', MAXIMO_DE_ARCHIVO_DE_COMPROBANTE) : url('image/jpeg', 800);
    });
    expect(elegido).toBe(url('image/jpeg', 800));
    expect(pedidos).toEqual(['image/webp@1', 'image/jpeg@1', 'image/webp@1', 'image/jpeg@1', 'image/webp@0.75', 'image/jpeg@0.75']);
    expect(elegirImagenDeComprobante(() => null)).toBeNull();
    expect(elegirImagenDeComprobante(() => url('image/jpeg', MAXIMO_DE_ARCHIVO_DE_COMPROBANTE))).toBeNull();
    expect(INTENTOS_DE_COMPROBANTE.at(-1)).toMatchObject({ tipo: 'image/jpeg' });
  });
  it('el nombre lleva la extensión del formato final y no pasa del máximo', () => {
    expect(nombreDelComprobante('yape rosa.PNG', 'image/webp')).toBe('yape rosa.webp');
    expect(nombreDelComprobante('voucher.pdf', 'application/pdf')).toBe('voucher.pdf');
    expect(nombreDelComprobante('a/b:c.jpg', 'image/jpeg')).toBe('a-b-c.jpg');
    expect(nombreDelComprobante('.png', 'image/jpeg')).toBe('comprobante.jpg');
    const largo = nombreDelComprobante(`${'x'.repeat(300)}.jpg`, 'image/jpeg');
    expect(largo).toHaveLength(MAXIMO_DE_NOMBRE_DE_ARCHIVO);
    expect(largo.endsWith('.jpg')).toBe(true);
  });
  it('saca el tipo y los bytes de un data: permitido', () => {
    expect(tipoDeDataUrl(url('application/pdf', 4))).toBe('application/pdf');
    expect(tipoDeDataUrl('data:text/html;base64,AAAA')).toBeNull();
    const pdf = bytesDeDataUrl(`data:application/pdf;base64,${btoa('%PDF')}`);
    expect(pdf?.tipo).toBe('application/pdf');
    expect(Array.from(pdf?.bytes ?? [])).toEqual([37, 80, 68, 70]);
    expect(bytesDeDataUrl('data:text/html;base64,AAAA')).toBeNull();
  });
});
