import { describe, expect, it } from 'vitest';
import { esPosibleDuplicado, posiblesDuplicados } from './pagos-duplicados.js';

const base = { proveedorId: 'p1', montoCentimos: 50_000, venceEn: '2026-12-20' };

describe('posibles duplicados (§5.8)', () => {
  it('mismo proveedor, mismo monto y vencimiento a 3 días o menos', () => {
    expect(esPosibleDuplicado(base, { ...base })).toBe(true);
    expect(esPosibleDuplicado(base, { ...base, venceEn: '2026-12-23' })).toBe(true);
    expect(esPosibleDuplicado(base, { ...base, venceEn: '2026-12-17' })).toBe(true);
  });

  it('a 4 días, otro monto u otro proveedor no lo es', () => {
    expect(esPosibleDuplicado(base, { ...base, venceEn: '2026-12-24' })).toBe(false);
    expect(esPosibleDuplicado(base, { ...base, venceEn: '2026-12-16' })).toBe(false);
    expect(esPosibleDuplicado(base, { ...base, montoCentimos: 50_001 })).toBe(false);
    expect(esPosibleDuplicado(base, { ...base, proveedorId: 'p2' })).toBe(false);
  });

  it('cruza el fin de mes y de año', () => {
    expect(esPosibleDuplicado({ ...base, venceEn: '2026-12-30' }, { ...base, venceEn: '2027-01-02' })).toBe(true);
    expect(esPosibleDuplicado({ ...base, venceEn: '2026-12-30' }, { ...base, venceEn: '2027-01-03' })).toBe(false);
  });

  it('filtra una lista conservando los datos extra', () => {
    const lista = [{ ...base, id: 'a' }, { ...base, id: 'b', montoCentimos: 1 }, { ...base, id: 'c', venceEn: '2026-12-21' }];
    expect(posiblesDuplicados(base, lista).map((x) => x.id)).toEqual(['a', 'c']);
  });
});
