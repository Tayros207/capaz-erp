import { describe, expect, it } from 'vitest';
import { codigoDeConstancia, puedeCertificarse, type DeudaPorCertificar } from './constancia.js';

const pagada: DeudaPorCertificar = { tipo: 'por_cobrar', estado: 'pagada', totalCentimos: 24_000, abonadoCentimos: 24_000 };
const motivo = (d: Partial<DeudaPorCertificar>) => {
  const r = puedeCertificarse({ ...pagada, ...d });
  return r.ok ? null : r.mensaje;
};

describe('puedeCertificarse', () => {
  it('solo una cuenta por cobrar pagada del todo', () => {
    expect(motivo({})).toBeNull();
    expect(motivo({ estado: 'parcial', abonadoCentimos: 10_000 })).toMatch(/falta cobrar S\/ 140\.00/);
    expect(motivo({ estado: 'pendiente', abonadoCentimos: 0 })).toMatch(/falta cobrar S\/ 240\.00/);
    expect(motivo({ estado: 'anulada', abonadoCentimos: 0 })).toMatch(/anulada/);
    expect(motivo({ tipo: 'por_pagar' })).toMatch(/solo para lo que te deben/);
  });
});

describe('codigoDeConstancia', () => {
  it('lleva cuatro cifras como mínimo', () => {
    expect(codigoDeConstancia(2026, 7)).toBe('CC-2026-0007');
    expect(codigoDeConstancia(2026, 12_345)).toBe('CC-2026-12345');
  });
});
