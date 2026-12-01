import { describe, expect, it } from 'vitest';
import { anchoDeBarra, repartir, tramoDe } from './lo-que-viene-logica.ts';

const HOY = '2026-12-01';

describe('dinero que viene', () => {
  it('reparte por semanas según el vencimiento', () => {
    expect(['2026-11-30', '2026-12-01', '2026-12-07', '2026-12-08', '2026-12-15', '2026-12-29', null].map((v) => tramoDe(v, HOY))).toEqual(['vencido', 's1', 's1', 's2', 's34', 'despues', 'despues']);
  });

  it('suma lo que entra y lo que sale por separado', () => {
    const t = repartir([{ saldoCentimos: 100, venceEn: '2026-12-02' }, { saldoCentimos: 50, venceEn: '2026-12-03' }], [{ saldoCentimos: 70, venceEn: '2026-11-01' }], HOY);
    expect(t.map((x) => [x.clave, x.entra, x.sale])).toEqual([['vencido', 0, 70], ['s1', 150, 0], ['s2', 0, 0], ['s34', 0, 0], ['despues', 0, 0]]);
  });

  it('una barra pequeña se sigue viendo y el cero no pinta', () => {
    expect([anchoDeBarra(0, 100), anchoDeBarra(1, 1000), anchoDeBarra(1000, 1000)]).toEqual([0, 4, 100]);
  });
});
