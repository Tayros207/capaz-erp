import { describe, expect, it } from 'vitest';
import { interpretarResultadoDeLote, lineaDeOmitido } from './logica-aprobacion.ts';

const pago = (codigo: string, estado: 'pendiente' | 'aprobado' | 'rechazado') => ({ id: codigo, codigo, estado });

describe('lineaDeOmitido', () => {
  it('lleva el código del pago y la razón', () => {
    expect(lineaDeOmitido({ codigo: 'PAG-2026-0007', mensaje: 'El pago supera el máximo por pago.' })).toBe('PAG-2026-0007: El pago supera el máximo por pago.');
  });
  it('sin código, solo la razón', () => {
    expect(lineaDeOmitido({ codigo: null, mensaje: 'No existe ese pago.' })).toBe('No existe ese pago.');
  });
});

describe('interpretarResultadoDeLote', () => {
  it('todos aprobados: éxito sin omitidos', () => {
    const r = interpretarResultadoDeLote('aprobar', { pagos: [pago('A', 'aprobado'), pago('B', 'aprobado')], omitidos: [] });
    expect(r).toEqual({ mensaje: '2 pagos aprobados.', tono: 'exito', lineasDeOmitidos: [] });
  });

  it('la primera de dos aprobaciones no cuenta como aprobado: avisa que falta otra persona', () => {
    const r = interpretarResultadoDeLote('aprobar', { pagos: [pago('A', 'aprobado'), pago('B', 'pendiente')], omitidos: [] });
    expect(r.tono).toBe('aviso');
    expect(r.mensaje).toBe('1 pago aprobado · 1 pago con su primera aprobación: falta la de otra persona.');
  });

  it('muestra cada omitido con su razón', () => {
    const r = interpretarResultadoDeLote('aprobar', {
      pagos: [pago('A', 'aprobado')],
      omitidos: [{ id: 'B', codigo: 'PAG-2026-0002', mensaje: 'No puedes aprobar un pago que programaste tú.' }, { id: 'C', codigo: null, mensaje: 'Falta la cuenta de destino.' }],
    });
    expect(r.tono).toBe('aviso');
    expect(r.mensaje).toBe('1 pago aprobado · 2 pagos no cambiaron.');
    expect(r.lineasDeOmitidos).toEqual(['PAG-2026-0002: No puedes aprobar un pago que programaste tú.', 'Falta la cuenta de destino.']);
  });

  it('si no cambió ninguno, es un error y conserva las razones', () => {
    const r = interpretarResultadoDeLote('aprobar', { pagos: [], omitidos: [{ id: 'A', codigo: 'PAG-1', mensaje: 'Supera el máximo por día.' }] });
    expect(r.tono).toBe('error');
    expect(r.mensaje).toBe('No se aprobó ningún pago.');
    expect(r.lineasDeOmitidos).toEqual(['PAG-1: Supera el máximo por día.']);
  });

  it('rechazar cuenta los rechazados, no mira la primera aprobación', () => {
    const r = interpretarResultadoDeLote('rechazar', { pagos: [pago('A', 'rechazado')], omitidos: [] });
    expect(r).toEqual({ mensaje: '1 pago rechazado.', tono: 'exito', lineasDeOmitidos: [] });
    expect(interpretarResultadoDeLote('rechazar', { pagos: [], omitidos: [] }).mensaje).toBe('No se rechazó ningún pago.');
  });
});
