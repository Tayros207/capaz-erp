import { describe, expect, it } from 'vitest';
import { plazoDe, porUrgencia } from './plazo.ts';

describe('cuenta regresiva de entrega', () => {
  it('dice cuánto falta o cuánto se pasó', () => {
    const hoy = '2026-12-01';
    expect(['2026-11-28', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-06', null].map((d) => plazoDe(d, hoy).texto)).toEqual(['Atrasado 3 días', 'Atrasado 1 día', 'Entregar hoy', 'Entregar mañana', 'Faltan 5 días', 'Sin fecha de entrega']);
  });

  it('ordena por urgencia y deja al final lo que no tiene fecha', () => {
    const lista = [{ entregaEl: null }, { entregaEl: '2026-12-09' }, { entregaEl: '2026-11-01' }];
    expect([...lista].sort(porUrgencia).map((p) => p.entregaEl)).toEqual(['2026-11-01', '2026-12-09', null]);
  });
});
