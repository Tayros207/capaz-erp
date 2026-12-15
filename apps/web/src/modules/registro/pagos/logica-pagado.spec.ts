import { describe, expect, it } from 'vitest';
import { argumentosDePagado, pagadoEnBlanco, validarPagado } from './logica-pagado.ts';

const hoy = '2026-12-15';
const archivo = { nombre: 'voucher.jpg', dataUrl: 'data:image/jpeg;base64,AAAA' };

describe('marcar pagado', () => {
  it('exige número de operación, archivo o ambos', () => {
    expect(validarPagado(pagadoEnBlanco(hoy), hoy).prueba).toMatch(/número de operación/);
    expect(validarPagado({ ...pagadoEnBlanco(hoy), numeroDeOperacion: '00458712' }, hoy)).toEqual({});
    expect(validarPagado({ ...pagadoEnBlanco(hoy), archivo }, hoy)).toEqual({});
  });
  it('la fecha no puede ser futura', () => {
    expect(validarPagado({ ...pagadoEnBlanco(hoy), fecha: '2026-12-16', numeroDeOperacion: '1' }, hoy).fecha).toMatch(/futura/);
  });
  it('un solo envío con todo: fecha, medio, cuenta, número y archivo', () => {
    expect(argumentosDePagado('p1', { fecha: hoy, medioDePago: 'yape', cuentaId: 'c1', numeroDeOperacion: ' 123 ', archivo })).toEqual({ id: 'p1', fecha: hoy, medioDePago: 'yape', cuentaId: 'c1', numeroDeOperacion: '123', archivo });
    expect(argumentosDePagado('p1', { ...pagadoEnBlanco(hoy), numeroDeOperacion: '9' })).toEqual({ id: 'p1', fecha: hoy, medioDePago: 'transferencia', numeroDeOperacion: '9' });
  });
});
