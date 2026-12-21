import { describe, expect, it } from 'vitest';
import { ALTO_A4_PX, accionesDeImagen, escalaDeImagen, esImagenLarga, nombreDeImagen } from './logica-imagen.ts';

describe('nombreDeImagen', () => {
  it('usa el nombre del documento y termina en .png', () => {
    expect(nombreDeImagen('Cotización COT-2026-0007 - Cristina')).toBe('Cotización COT-2026-0007 - Cristina.png');
  });
  it('sin nombre usa «Documento»', () => {
    expect(nombreDeImagen('   ')).toBe('Documento.png');
  });
});

describe('escalaDeImagen', () => {
  it('una hoja A4 sale al triple', () => {
    expect(escalaDeImagen(794, ALTO_A4_PX)).toBe(3);
  });
  it('un ticket angosto se agranda hasta unos 1200 px de ancho, para que se lea', () => {
    expect(397 * escalaDeImagen(397, 560)).toBeGreaterThanOrEqual(1200);
  });
  it('un documento muy largo se achica para que el celular pueda crearlo', () => {
    const alto = ALTO_A4_PX * 8;
    const escala = escalaDeImagen(794, alto);
    expect(escala).toBeLessThan(3);
    expect(794 * escala * (alto * escala)).toBeLessThanOrEqual(16_000_000 + 1);
    expect(alto * escala).toBeLessThanOrEqual(16_000);
  });
});

describe('esImagenLarga', () => {
  it('avisa solo cuando pasa de una hoja A4', () => {
    expect(esImagenLarga(500)).toBe(false);
    expect(esImagenLarga(ALTO_A4_PX)).toBe(false);
    expect(esImagenLarga(ALTO_A4_PX * 1.5)).toBe(true);
  });
});

describe('accionesDeImagen', () => {
  const claves = (c: { compartir: boolean; copiar: boolean }) => accionesDeImagen(c).map((a) => a.clave);
  it('en el celular lo primero es compartir', () => {
    expect(claves({ compartir: true, copiar: true })).toEqual(['compartir', 'copiar', 'descargar']);
  });
  it('en la computadora sin compartir, lo primero es copiar', () => {
    expect(claves({ compartir: false, copiar: true })).toEqual(['copiar', 'descargar']);
  });
  it('descargar está siempre', () => {
    expect(claves({ compartir: false, copiar: false })).toEqual(['descargar']);
  });
});
