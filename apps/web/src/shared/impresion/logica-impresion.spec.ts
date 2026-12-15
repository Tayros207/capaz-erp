import { describe, expect, it } from 'vitest';
import {
  AVISO_DOCUMENTO_INTERNO,
  ALTO_DE_PAPEL_MM,
  ESCALA_MINIMA_DE_HOJA,
  alineacionPorDefecto,
  escalaParaUnaHoja,
  filasDeTotales,
  formatoDeHoja,
  formatearCelda,
  lineasDelEncabezado,
  lineasDelPie,
  nombreDelDocumento, partirTitulo,
  normalizarEmpresa,
  renglonesDeDocumento,
  totalesConIgv,
  totalesDesdeTotal,
} from './logica-impresion.ts';

describe('normalizarEmpresa', () => {
  it('vacío o nulo da todo nulo', () => {
    expect(normalizarEmpresa(null).razonSocial).toBeNull();
    expect(normalizarEmpresa({ ruc: '   ', telefono: '' }).ruc).toBeNull();
  });
  it('recorta espacios y solo acepta logos data:image', () => {
    const e = normalizarEmpresa({ razonSocial: '  Taller SAC ', logoDataUrl: 'https://x/logo.png' });
    expect(e.razonSocial).toBe('Taller SAC');
    expect(e.logoDataUrl).toBeNull();
    expect(normalizarEmpresa({ logoDataUrl: 'data:image/png;base64,AAA' }).logoDataUrl).toContain('data:image/png');
  });
});

describe('orden de bloques', () => {
  it('encabezado: RUC, dirección, contacto; omite lo vacío', () => {
    const e = normalizarEmpresa({ ruc: '20123456789', direccionFiscal: 'Av. Sur 1', telefono: '999', correo: 'a@b.pe' });
    expect(lineasDelEncabezado(e)).toEqual(['RUC 20123456789', 'Av. Sur 1', 'Tel. 999 · a@b.pe']);
    expect(lineasDelEncabezado(normalizarEmpresa({ correo: 'a@b.pe' }))).toEqual(['a@b.pe']);
  });
  it('pie: texto libre y luego el aviso', () => {
    expect(lineasDelPie('Gracias')).toEqual(['Gracias', AVISO_DOCUMENTO_INTERNO]);
    expect(lineasDelPie(null, null)).toEqual([]);
    expect(lineasDelPie(' ', 'Otro aviso')).toEqual(['Otro aviso']);
  });
});

describe('celdas y totales', () => {
  it('formatea según columna', () => {
    expect(formatearCelda(123450, 'soles')).toBe('S/ 1,234.50');
    expect(formatearCelda(null)).toBe('—');
    expect(formatearCelda('Hola')).toBe('Hola');
    expect(formatearCelda(2.5, 'numero')).toBe('2.5');
    expect(alineacionPorDefecto('soles')).toBe('derecha');
    expect(alineacionPorDefecto('texto')).toBe('izquierda');
  });
  it('IGV sobre la base y desde el total', () => {
    expect(totalesConIgv(10000)).toEqual({ subtotal: 10000, igv: 1800, total: 11800 });
    const t = totalesDesdeTotal(11800);
    expect(t).toEqual({ subtotal: 10000, igv: 1800, total: 11800 });
    const r = totalesDesdeTotal(10001);
    expect(r.subtotal + r.igv).toBe(10001);
  });
  it('filas de totales', () => {
    const f = filasDeTotales(totalesConIgv(10000));
    expect(f.map((x) => x.etiqueta)).toEqual(['Subtotal', 'IGV (18%)', 'Total']);
    expect(f[2]).toMatchObject({ valor: 'S/ 118.00', destacado: true });
  });
});

describe('crédito del ERP', () => {
  it('dice quién generó el documento', async () => {
    const { TEXTO_DE_CREDITO } = await import('./logica-impresion.ts');
    expect(TEXTO_DE_CREDITO).toBe('Generado por ERP Capaz, un producto de Datayros');
  });
});

describe('formato de hoja', () => {
  it('sin precios: A6 hasta 2, A5 hasta 8, luego A4', () => {
    expect([0, 1, 2, 3, 8, 9].map((n) => formatoDeHoja('sin-precios', n))).toEqual(['a6', 'a6', 'a6', 'a5', 'a5', 'a4']);
  });
  it('con precios: A6 hasta 1, A5 hasta 6, luego A4', () => {
    expect([1, 2, 6, 7].map((n) => formatoDeHoja('con-precios', n))).toEqual(['a6', 'a5', 'a5', 'a4']);
  });
  it('cuenta renglones por líneas, texto largo y notas', () => {
    expect(renglonesDeDocumento(['Polo'])).toBe(1);
    expect(renglonesDeDocumento(['x'.repeat(80)])).toBe(1);
    expect(renglonesDeDocumento(['x'.repeat(81)])).toBe(2);
    expect(renglonesDeDocumento(['', '  Polo  '])).toBe(2);
    expect(renglonesDeDocumento([], null)).toBe(0);
    expect(renglonesDeDocumento(['Polo'], '   ')).toBe(1);
    expect(renglonesDeDocumento(['Polo'], 'x'.repeat(100))).toBe(2);
    expect(renglonesDeDocumento(['Polo'], 'x'.repeat(101))).toBe(3);
  });
});

describe('nombreDelDocumento (el que el navegador propone al guardar como PDF)', () => {
  it('une el título con el cliente', () => {
    expect(nombreDelDocumento('Cotización COT-2026-0042', 'Comercial Los Andes')).toBe('Cotización COT-2026-0042 - Comercial Los Andes');
  });
  it('sin cliente queda solo el título', () => {
    expect(nombreDelDocumento('Ticket MOV-2026-0140', null)).toBe('Ticket MOV-2026-0140');
    expect(nombreDelDocumento('Estado de cuenta', '   ')).toBe('Estado de cuenta');
  });
  it('quita los caracteres que un nombre de archivo no admite', () => {
    expect(nombreDelDocumento('Guía de entrega (por emitir)', 'A/B: "Hnos" <SAC>.')).toBe('Guía de entrega (por emitir) - A B Hnos SAC');
  });
});

describe('partirTitulo', () => {
  it('separa el tipo del número', () => {
    expect(partirTitulo('Cotización COT-2026-0042')).toEqual({ tipo: 'Cotización', numero: 'COT-2026-0042', detalle: null });
    expect(partirTitulo('Nota de pedido PED-PRI-2026-0010 · versión 2')).toEqual({ tipo: 'Nota de pedido', numero: 'PED-PRI-2026-0010', detalle: 'versión 2' });
    expect(partirTitulo('Guía de entrega G001-000007 — ANULADA')).toEqual({ tipo: 'Guía de entrega', numero: 'G001-000007', detalle: 'ANULADA' });
  });
  it('un título sin número queda entero', () => {
    expect(partirTitulo('Estado de cuenta')).toEqual({ tipo: 'Estado de cuenta', numero: null, detalle: null });
    expect(partirTitulo('Guía de entrega (por emitir)')).toEqual({ tipo: 'Guía de entrega (por emitir)', numero: null, detalle: null });
  });
});

describe('escalaParaUnaHoja (achicar lo justo para que salga en una sola hoja)', () => {
  const px = (mm: number) => (mm * 96) / 25.4;

  it('si el contenido cabe en el papel no se achica', () => {
    expect(escalaParaUnaHoja(px(120), 'a4')).toBe(1);
    expect(escalaParaUnaHoja(px(ALTO_DE_PAPEL_MM.a5 - 1), 'a5')).toBe(1);
  });

  it('si no cabe, se achica en proporción y siempre hacia abajo para que sobre un poco de papel', () => {
    const e = escalaParaUnaHoja(px(400), 'a4');
    expect(e).toBeLessThan(296 / 400 + 0.001);
    expect(e).toBeGreaterThan(0.7);
    expect(px(400) * e).toBeLessThanOrEqual(px(ALTO_DE_PAPEL_MM.a4));
  });

  it('el mismo contenido se achica más en A5 que en A4', () => {
    expect(escalaParaUnaHoja(px(300), 'a5')).toBeLessThan(escalaParaUnaHoja(px(300), 'a4'));
  });

  it('nunca baja del mínimo legible: más allá, sigue en otra hoja', () => {
    expect(escalaParaUnaHoja(px(2000), 'a4')).toBe(ESCALA_MINIMA_DE_HOJA);
  });

  it('un alto desconocido (sin medidas, como en pruebas) no achica', () => {
    expect(escalaParaUnaHoja(0, 'a4')).toBe(1);
    expect(escalaParaUnaHoja(Number.NaN, 'a4')).toBe(1);
  });
});
