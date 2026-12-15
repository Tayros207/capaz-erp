import { describe, expect, it } from 'vitest';
import { admiteComprobantes, revisarArchivoDeComprobante } from './pagos-comprobantes.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const PDF = Buffer.from('%PDF-1.4\n%%EOF');
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0, 0, 0, 0]), Buffer.from('WEBPVP8 ')]);
const url = (tipo: string, b: Buffer) => `data:${tipo};base64,${b.toString('base64')}`;

describe('archivo de comprobante', () => {
  it('acepta PNG, JPEG, WebP y PDF cuyo contenido coincide con el tipo', () => {
    expect(revisarArchivoDeComprobante(url('image/png', PNG))).toEqual({ ok: true, tipo: 'image/png' });
    expect(revisarArchivoDeComprobante(url('image/jpeg', JPG))).toEqual({ ok: true, tipo: 'image/jpeg' });
    expect(revisarArchivoDeComprobante(url('image/webp', WEBP))).toEqual({ ok: true, tipo: 'image/webp' });
    expect(revisarArchivoDeComprobante(url('application/pdf', PDF))).toEqual({ ok: true, tipo: 'application/pdf' });
  });

  it('rechaza otros tipos, SVG, direcciones externas y texto suelto', () => {
    for (const malo of [url('image/svg+xml', Buffer.from('<svg/>')), url('image/gif', Buffer.from('GIF89a')), 'https://malo.pe/x.png', 'hola', url('text/html', Buffer.from('<b>x'))]) {
      expect(revisarArchivoDeComprobante(malo).ok, malo).toBe(false);
    }
  });

  it('rechaza un archivo que dice ser una cosa y es otra', () => {
    expect(revisarArchivoDeComprobante(url('image/png', PDF)).ok).toBe(false);
    expect(revisarArchivoDeComprobante(url('application/pdf', Buffer.from('<script>alert(1)</script>'))).ok).toBe(false);
  });

  it('rechaza el que pasa de 150 000 caracteres', () => {
    const grande = `data:application/pdf;base64,${Buffer.concat([PDF, Buffer.alloc(120_000)]).toString('base64')}`;
    expect(grande.length).toBeGreaterThan(150_000);
    expect(revisarArchivoDeComprobante(grande).ok).toBe(false);
  });

  it('admite justo el tamaño máximo', () => {
    const relleno = Buffer.concat([PDF, Buffer.alloc(112_000)]);
    const u = url('application/pdf', relleno);
    expect(u.length).toBeLessThanOrEqual(150_000);
    expect(revisarArchivoDeComprobante(u).ok).toBe(true);
  });
});

describe('estado del pago', () => {
  it('un pago anulado o rechazado no recibe comprobantes; el resto sí', () => {
    expect(admiteComprobantes('anulado').ok).toBe(false);
    expect(admiteComprobantes('rechazado').ok).toBe(false);
    for (const e of ['pendiente', 'aprobado', 'en_lote', 'pagado'] as const) expect(admiteComprobantes(e).ok).toBe(true);
  });
});
