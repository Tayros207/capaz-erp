import { describe, expect, it } from 'vitest';
import { ESTADOS_DE_PAGO_A_PROVEEDOR } from '@capaz/shared';
import { estaVivo, puedeAnularse, puedeEditarse, puedePasar, puedeRechazarse, type EstadoDePago } from './pagos-estados.js';

describe('máquina de estados de un pago (D3)', () => {
  it('«fallido» no es un estado', () => {
    expect([...ESTADOS_DE_PAGO_A_PROVEEDOR]).toEqual(['pendiente', 'aprobado', 'en_lote', 'pagado', 'rechazado', 'anulado']);
  });

  it('el camino feliz: pendiente → aprobado → en lote → pagado', () => {
    for (const [a, b] of [['pendiente', 'aprobado'], ['aprobado', 'en_lote'], ['en_lote', 'pagado']] as const) expect(puedePasar(a, b)).toEqual({ ok: true });
  });

  it('un pago fallido vuelve a pendiente y uno sacado del lote a aprobado', () => {
    expect(puedePasar('en_lote', 'pendiente').ok).toBe(true);
    expect(puedePasar('en_lote', 'aprobado').ok).toBe(true);
  });

  it('pagado y anulado son finales', () => {
    for (const hasta of ESTADOS_DE_PAGO_A_PROVEEDOR) {
      expect(puedePasar('pagado', hasta).ok, `pagado→${hasta}`).toBe(false);
      expect(puedePasar('anulado', hasta).ok, `anulado→${hasta}`).toBe(false);
    }
  });

  it('no se salta pasos: de pendiente no se va a lote ni a pagado', () => {
    expect(puedePasar('pendiente', 'en_lote').ok).toBe(false);
    expect(puedePasar('pendiente', 'pagado').ok).toBe(false);
    expect(puedePasar('aprobado', 'pagado').ok).toBe(false);
  });

  it('solo se edita un pendiente o rechazado', () => {
    const editables = ESTADOS_DE_PAGO_A_PROVEEDOR.filter((e) => puedeEditarse(e).ok);
    expect(editables).toEqual(['pendiente', 'rechazado']);
  });

  it('solo se anula un pendiente o aprobado', () => {
    const anulables = ESTADOS_DE_PAGO_A_PROVEEDOR.filter((e) => puedeAnularse(e).ok);
    expect(anulables).toEqual(['pendiente', 'aprobado']);
    expect(puedeAnularse('pagado')).toMatchObject({ ok: false, codigo: 'conflicto' });
  });

  it('se rechaza un pendiente o aprobado', () => {
    expect(ESTADOS_DE_PAGO_A_PROVEEDOR.filter((e) => puedeRechazarse(e).ok)).toEqual(['pendiente', 'aprobado']);
  });

  it('están vivos los que aún pueden pagarse', () => {
    const vivos: EstadoDePago[] = ESTADOS_DE_PAGO_A_PROVEEDOR.filter(estaVivo);
    expect(vivos).toEqual(['pendiente', 'aprobado', 'en_lote']);
  });
});
