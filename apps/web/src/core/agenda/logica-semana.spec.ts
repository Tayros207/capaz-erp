import { describe, expect, it } from 'vitest';
import { destinosDeDia, diasDeLaSemana, diasVisibles, lunesDe, nombreCortoDeDia, posicionEnSemana, rotuloDeSemana } from './logica-semana.ts';

describe('semana de trabajo', () => {
  it('el lunes de cualquier día de la semana, también domingo y cruzando de año', () => {
    expect(lunesDe('2026-12-15')).toBe('2026-12-14'); // martes
    expect(lunesDe('2026-12-14')).toBe('2026-12-14');
    expect(lunesDe('2026-12-20')).toBe('2026-12-14'); // domingo
    expect(lunesDe('2027-01-01')).toBe('2026-12-28');
    expect(posicionEnSemana('2026-12-20')).toBe(6);
  });
  it('lunes a sábado, y el domingo solo si hay algo', () => {
    expect(diasVisibles('2026-12-14', false)).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']);
    expect(diasVisibles('2026-12-14', true).at(-1)).toBe('2026-12-20');
    expect(diasDeLaSemana('2026-12-28')[6]).toBe('2027-01-03');
  });
  it('rotula días y semanas', () => {
    expect(nombreCortoDeDia('2026-12-15', '2026-12-15')).toBe('Hoy 15');
    expect(nombreCortoDeDia('2026-12-19', '2026-12-15')).toBe('Sáb 19');
    expect(rotuloDeSemana('2026-12-14')).toBe('14 al 20 de diciembre');
    expect(rotuloDeSemana('2026-12-28')).toBe('28 de diciembre al 3 de enero');
  });
  it('ofrece los días de la semana, mañana si no está a la vista y «Sin fecha», sin el día actual', () => {
    const dias = diasVisibles('2026-12-14', false);
    expect(destinosDeDia(dias, '2026-12-15', '2026-12-16').map((d) => d.etiqueta)).toEqual(['lunes 14 de diciembre', 'Hoy', 'jueves 17 de diciembre', 'viernes 18 de diciembre', 'sábado 19 de diciembre', 'Sin fecha']);
    const otra = destinosDeDia(diasVisibles('2026-12-21', false), '2026-12-15', '2026-12-22');
    expect(otra.slice(0, 2).map((d) => d.etiqueta)).toEqual(['Hoy', 'Mañana']);
    expect(otra.at(-1)).toEqual({ dia: null, etiqueta: 'Sin fecha' });
    expect(destinosDeDia(dias, '2026-12-15', null).some((d) => d.dia === null)).toBe(false);
  });
});
