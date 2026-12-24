import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { FilaDePagoDto } from '@capaz/shared';
import { TarjetaDePago } from './tarjeta-de-pago.tsx';

const fila = (extra: Partial<FilaDePagoDto> = {}): FilaDePagoDto => ({
  colaboradorId: 'rosa', colaboradorNombre: 'Rosa Mamani', cargo: 'Prensista', periodo: { desde: '2026-12-14', hasta: '2026-12-20' }, situacion: 'por_pagar', pago: null,
  acuerdo: { id: 'ac', colaboradorId: 'rosa', periodo: 'semanal', montoCentimos: 35_000, medioHabitual: 'yape', porFaltaCentimos: null, vigenteDesde: '2026-12-01', vigente: true, creadoEn: '2026-12-01T10:00:00.000Z' },
  propuesta: { baseCentimos: 35_000, descuentos: [], aPagarCentimos: 35_000 }, adelantos: [], asistencia: null, faltaSugerida: null, periodoRecortado: false, ...extra,
});
const html = (f: FilaDePagoDto, seleccion?: { elegible: boolean; elegida: boolean; alAlternar: () => void }) => renderToStaticMarkup(<TarjetaDePago fila={f} alAbrir={() => undefined} seleccion={seleccion ?? null} />);

describe('tarjeta de pago', () => {
  it('con el período entero muestra cuánto se le paga', () => {
    const h = html(fila());
    expect(h).toContain('Rosa Mamani');
    expect(h).toContain('Del 14 al 20 dic');
    expect(h).toContain('Se le paga el dom 20 dic');
    expect(h).toContain('S/ 350.00');
    expect(h).not.toContain('Período incompleto');
  });
  it('si está atrasado dice cuándo debió pagarse', () => {
    expect(html(fila({ situacion: 'atrasado', periodo: { desde: '2026-12-07', hasta: '2026-12-13' } }))).toContain('Debió pagarse el dom 13 dic');
  });
  it('con el período incompleto avisa y no muestra el monto del acuerdo', () => {
    const h = html(fila({ periodoRecortado: true, propuesta: null, periodo: { desde: '2026-12-16', hasta: '2026-12-20' } }));
    expect(h).toContain('Del 16 al 20 dic');
    expect(h).toContain('Período incompleto: escribe cuánto le toca');
    expect(h).not.toContain('S/ 350.00');
    expect(h).not.toContain('Decir cuánto gana');
  });
  it('al pagar a varios, la fila incompleta queda a la vista pero sin casilla', () => {
    const recortada = fila({ periodoRecortado: true, propuesta: null });
    expect(html(recortada, { elegible: false, elegida: false, alAlternar: () => undefined })).not.toContain('checkbox');
    expect(html(fila(), { elegible: true, elegida: false, alAlternar: () => undefined })).toContain('checkbox');
  });
});
