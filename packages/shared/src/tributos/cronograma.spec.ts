import { describe, expect, it } from 'vitest';
import { faltaParaElVencimiento, textoDelPlazo, vencimientoDelMes } from './cronograma.js';
import { mesesDelAnio } from './registros.js';

const ruc = (digito: number) => `2060000000${digito}`;

describe('cronograma de vencimientos', () => {
  it('da la fecha de la tabla de SUNAT según el último dígito del RUC', () => {
    expect(vencimientoDelMes('2026-11', ruc(1))).toEqual({ declaracion: '2026-12-18', registros: '2026-12-17' });
    expect(vencimientoDelMes('2026-01', ruc(0))).toEqual({ declaracion: '2026-02-16', registros: '2026-02-13' });
    expect(vencimientoDelMes('2026-07', ruc(7))).toEqual({ declaracion: '2026-08-24', registros: '2026-08-21' });
    expect(vencimientoDelMes('2026-06', ruc(4))?.declaracion).toBe('2026-07-20');
  });

  it('lo de diciembre vence en enero del año siguiente', () => {
    expect(vencimientoDelMes('2026-12', ruc(1))).toEqual({ declaracion: '2027-01-19', registros: '2027-01-18' });
  });

  it('toda fecha cae de lunes a viernes, después del mes, y el registro va antes que la declaración', () => {
    for (const mes of mesesDelAnio(2026)) {
      for (let d = 0; d <= 9; d++) {
        const v = vencimientoDelMes(mes, ruc(d))!;
        for (const dia of [v.declaracion, v.registros]) expect([1, 2, 3, 4, 5], `${mes} ${d} ${dia}`).toContain(new Date(`${dia}T00:00:00Z`).getUTCDay());
        expect(v.registros > `${mes}-31` && v.registros < v.declaracion).toBe(true);
      }
    }
  });

  it('sin el cronograma del año o sin RUC no inventa una fecha: dice qué falta', () => {
    expect(vencimientoDelMes('2027-01', ruc(1))).toBeNull();
    expect(faltaParaElVencimiento('2027-01', ruc(1))).toContain('cronograma de SUNAT de 2027');
    expect(faltaParaElVencimiento('2026-12', null)).toContain('RUC');
    expect(faltaParaElVencimiento('2026-12', ruc(1))).toBeNull();
  });

  it('dice el plazo en palabras', () => {
    expect(['2026-12-18', '2026-12-14', '2026-12-13', '2026-12-12', '2026-12-10'].map((d) => textoDelPlazo(d, '2026-12-13'))).toEqual(['vence en 5 días', 'vence mañana', 'vence hoy', 'venció ayer', 'venció hace 3 días']);
  });
});
