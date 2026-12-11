import { describe, expect, it } from 'vitest';
import { POLITICA_FISCAL_POR_DEFECTO } from '@capaz/shared';
import { describirPolitica, problemasDeLaPolitica, reglasLimpias, rentaQueRige } from './logica.ts';

describe('la renta que rige', () => {
  it('la de la empresa si puso una; si no, la del régimen; el Nuevo RUS no calcula', () => {
    expect(rentaQueRige({ regimen: 'rmt', tasaDeRentaMilesimas: null })).toBe(1000);
    expect(rentaQueRige({ regimen: 'rer', tasaDeRentaMilesimas: null })).toBe(1500);
    expect(rentaQueRige({ regimen: 'rmt', tasaDeRentaMilesimas: 1500 })).toBe(1500);
    expect(rentaQueRige({ regimen: 'rmt', tasaDeRentaMilesimas: 0 })).toBe(0);
    expect(rentaQueRige({ regimen: 'nrus', tasaDeRentaMilesimas: 1500 })).toBeNull();
  });
});

describe('describir la política', () => {
  it('dice régimen, IGV, renta y plazo', () => {
    expect(describirPolitica(POLITICA_FISCAL_POR_DEFECTO)).toBe('MYPE Tributario (RMT) · IGV 18 % · renta 1 % · se declara hasta 12 meses después de emitir');
    expect(describirPolitica({ ...POLITICA_FISCAL_POR_DEFECTO, regimen: 'nrus', mesesParaUsarCredito: 1 })).toContain('renta: cuota fija');
    expect(describirPolitica({ ...POLITICA_FISCAL_POR_DEFECTO, mesesParaUsarCredito: 1 })).toContain('hasta 1 mes después');
  });
});

describe('las reglas de serie', () => {
  it('quedan en mayúsculas, sin vacías ni repetidas', () => {
    expect(reglasLimpias([{ prefijo: ' fct ', tipo: '00' }, { prefijo: '', tipo: '01' }, { prefijo: 'FCT', tipo: '01' }, { prefijo: 'x1', tipo: '03' }])).toEqual([{ prefijo: 'FCT', tipo: '00' }, { prefijo: 'X1', tipo: '03' }]);
  });
  it('un prefijo con símbolos no se puede guardar; la política de partida sí', () => {
    expect(problemasDeLaPolitica(POLITICA_FISCAL_POR_DEFECTO)).toEqual([]);
    expect(problemasDeLaPolitica({ ...POLITICA_FISCAL_POR_DEFECTO, reglasDeSerie: [{ prefijo: 'F-1', tipo: '01' }] })).toHaveLength(1);
    expect(problemasDeLaPolitica({ ...POLITICA_FISCAL_POR_DEFECTO, tasaIgvMilesimas: 40_000 })).toHaveLength(1);
  });
});
