import { describe, expect, it } from 'vitest';
import { cabeEnElSaldo, deudaSePuedePagar, disponibleParaProgramar } from './pagos-saldo.js';

const deuda = (abonado = 0, total = 100_000) => ({ estado: abonado === 0 ? ('pendiente' as const) : ('parcial' as const), tipo: 'por_pagar', totalCentimos: total, abonadoCentimos: abonado });

describe('monto ≤ saldo menos lo comprometido (§5.1)', () => {
  it('lo disponible es saldo menos lo comprometido en otros pagos', () => {
    expect(disponibleParaProgramar(100_000, 0, 0)).toBe(100_000);
    expect(disponibleParaProgramar(100_000, 30_000, 20_000)).toBe(50_000);
    expect(disponibleParaProgramar(100_000, 30_000, 90_000)).toBe(0);
  });

  it('el pago igual a lo disponible pasa; uno más no', () => {
    expect(cabeEnElSaldo(50_000, deuda(30_000), 20_000)).toEqual({ ok: true });
    const r = cabeEnElSaldo(50_001, deuda(30_000), 20_000);
    expect(r).toMatchObject({ ok: false, codigo: 'conflicto' });
    expect(r.ok ? '' : r.mensaje).toContain('otros pagos por S/ 200.00');
  });

  it('un monto cero o negativo es inválido', () => {
    expect(cabeEnElSaldo(0, deuda(), 0)).toMatchObject({ ok: false, codigo: 'argumentos_invalidos' });
    expect(cabeEnElSaldo(-5, deuda(), 0).ok).toBe(false);
  });
});

describe('qué deudas admiten pagos', () => {
  it('solo por pagar y abiertas', () => {
    expect(deudaSePuedePagar({ tipo: 'por_pagar', estado: 'pendiente' })).toEqual({ ok: true });
    expect(deudaSePuedePagar({ tipo: 'por_pagar', estado: 'parcial' })).toEqual({ ok: true });
    expect(deudaSePuedePagar({ tipo: 'por_cobrar', estado: 'pendiente' }).ok).toBe(false);
    expect(deudaSePuedePagar({ tipo: 'por_pagar', estado: 'anulada' }).ok).toBe(false);
    expect(deudaSePuedePagar({ tipo: 'por_pagar', estado: 'pagada' }).ok).toBe(false);
  });
});
