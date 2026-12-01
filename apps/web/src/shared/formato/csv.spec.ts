import { describe, expect, it } from 'vitest';
import { aCsv, aSolesDeHoja } from './csv.ts';

describe('CSV para Excel', () => {
  it('escribe con BOM, comillas donde hace falta y finales de línea de Windows', () => {
    expect(aCsv([['Cliente', 'Monto'], ['Ana, Hnos. "SAC"', '10.00']])).toBe('﻿Cliente,Monto\r\n"Ana, Hnos. ""SAC""",10.00\r\n');
  });

  it('desarma las fórmulas pero deja los números negativos como números', () => {
    expect(aCsv([['=HYPERLINK("x")', '+51 999', '@a', '-50.00']])).toBe('﻿"\'=HYPERLINK(""x"")",\'+51 999,\'@a,-50.00\r\n');
  });

  it('pasa céntimos a soles con punto', () => {
    expect([aSolesDeHoja(123450), aSolesDeHoja(-5)]).toEqual(['1234.50', '-0.05']);
  });
});
