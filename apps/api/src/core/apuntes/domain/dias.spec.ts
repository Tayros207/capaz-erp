import { describe, expect, it } from 'vitest';
import { hoyEnZona } from '../../empresas/hoy.js';
import { diaSiguiente, estaAtrasado, momentoDelDia } from './dias.js';

describe('momentoDelDia', () => {
  it('compara con hoy', () => {
    expect(momentoDelDia('2026-03-09', '2026-03-10')).toBe('atrasado');
    expect(momentoDelDia('2026-03-10', '2026-03-10')).toBe('hoy');
    expect(momentoDelDia('2026-03-11', '2026-03-10')).toBe('futuro');
  });

  it('sin fecha no es de ningún día', () => {
    expect(momentoDelDia(null, '2026-03-10')).toBe('sin_fecha');
  });
});

describe('estaAtrasado', () => {
  it('solo lo anterior a hoy y sin hacer; lo hecho y lo que no tiene fecha no se atrasan', () => {
    expect(estaAtrasado('2026-03-09', false, '2026-03-10')).toBe(true);
    expect(estaAtrasado('2026-03-09', true, '2026-03-10')).toBe(false);
    expect(estaAtrasado('2026-03-10', false, '2026-03-10')).toBe(false);
    expect(estaAtrasado(null, false, '2026-03-10')).toBe(false);
  });
});

describe('el día en la zona de la empresa', () => {
  // 2026-03-11 04:59 UTC son las 23:59 del 10 en Lima (UTC−5); a las 05:00 UTC ya es el 11 en Lima.
  const alas2359 = new Date('2026-03-11T04:59:00Z');
  const alas0000 = new Date('2026-03-11T05:00:00Z');

  it('una entrega para el día 10 a las 23:59 de Lima todavía es de hoy; un minuto después está atrasada', () => {
    const justoAntes = hoyEnZona('America/Lima', alas2359).dia;
    const justoDespues = hoyEnZona('America/Lima', alas0000).dia;
    expect(justoAntes).toBe('2026-03-10');
    expect(justoDespues).toBe('2026-03-11');
    expect(momentoDelDia('2026-03-10', justoAntes)).toBe('hoy');
    expect(estaAtrasado('2026-03-10', false, justoAntes)).toBe(false);
    expect(estaAtrasado('2026-03-10', false, justoDespues)).toBe(true);
  });

  it('el mismo instante es de otro día en otra zona: manda la zona de la empresa, no la del servidor', () => {
    expect(hoyEnZona('America/Lima', alas2359).dia).toBe('2026-03-10');
    expect(hoyEnZona('UTC', alas2359).dia).toBe('2026-03-11');
    expect(hoyEnZona('Asia/Tokyo', alas2359).dia).toBe('2026-03-11');
  });

  it('un pedido sin fecha de entrega nunca está atrasado, a cualquier hora', () => {
    for (const instante of [alas2359, alas0000]) expect(estaAtrasado(null, false, hoyEnZona('America/Lima', instante).dia)).toBe(false);
  });
});

describe('diaSiguiente', () => {
  it('pasa de mes, de año y de febrero bisiesto', () => {
    expect(diaSiguiente('2026-03-10')).toBe('2026-03-11');
    expect(diaSiguiente('2026-03-31')).toBe('2026-04-01');
    expect(diaSiguiente('2026-12-31')).toBe('2027-01-01');
    expect(diaSiguiente('2028-02-28')).toBe('2028-02-29');
    expect(diaSiguiente('2026-02-28')).toBe('2026-03-01');
  });
});
