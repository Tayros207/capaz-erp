import { describe, expect, it } from 'vitest';
import { sanearEsquema } from '../domain/esquemas.js';
import { ValidadorAcotado, validarArgumentos } from './validador.js';

describe('saneado de esquemas ajenos', () => {
  it('quita `pattern` y `patternProperties` solo donde son palabras del esquema', () => {
    const r = sanearEsquema({
      type: 'object',
      properties: { pattern: { type: 'string', pattern: '^(a+)+$' }, codigo: { type: 'string', pattern: '[0-9]+' } },
      patternProperties: { '^x-': { type: 'string' } },
      additionalProperties: false,
    });
    expect(r).toEqual({ ok: true, esquema: { type: 'object', properties: { pattern: { type: 'string' }, codigo: { type: 'string' } } } });
  });

  it('quita `$id` y anclas, conserva referencias locales admitidas y rechaza las externas', () => {
    expect(sanearEsquema({ $id: 'https://x/y', type: 'object', $defs: { a: { $anchor: 'a', type: 'string' } }, properties: { b: { $ref: '#/$defs/a' } } })).toEqual({
      ok: true,
      esquema: { type: 'object', $defs: { a: { type: 'string' } }, properties: { b: { $ref: '#/$defs/a' } } },
    });
    expect(sanearEsquema({ type: 'object', properties: { b: { $ref: 'https://malo.ejemplo/s.json' } } })).toEqual({ ok: false, motivo: 'referencia_no_admitida' });
    // `$dynamicRef` no está en la lista blanca: se descarta (más permisivo, nunca más estricto).
    expect(sanearEsquema({ type: 'object', allOf: [{ $dynamicRef: 'otro.json#x' }] })).toEqual({ ok: true, esquema: { type: 'object', allOf: [{}] } });
  });

  it('rechaza esquemas enormes, muy profundos o sin forma', () => {
    expect(sanearEsquema({ type: 'object', description: 'x'.repeat(70_000) })).toEqual({ ok: false, motivo: 'muy_grande' });
    let profundo: Record<string, unknown> = { type: 'string' };
    for (let i = 0; i < 40; i++) profundo = { type: 'object', properties: { a: profundo } };
    expect(sanearEsquema(profundo)).toEqual({ ok: false, motivo: 'muy_profundo' });
    expect(sanearEsquema('nada')).toEqual({ ok: false, motivo: 'forma' });
    expect(sanearEsquema({ type: 'object', allOf: 'x' })).toEqual({ ok: false, motivo: 'forma' });
  });
});

describe('validación de argumentos con el validador del SDK', () => {
  const v = new ValidadorAcotado();
  const esquema = { type: 'object', properties: { consulta: { type: 'string', minLength: 1 }, limite: { type: 'integer', maximum: 50 } }, required: ['consulta'], additionalProperties: false };

  it('acepta lo correcto y rechaza lo que no cumple, en español', () => {
    expect(validarArgumentos(v, esquema, { consulta: 'plotter' })).toEqual({ ok: true });
    const r = validarArgumentos(v, esquema, { limite: 99, otro: true });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error.startsWith('Los datos no cumplen lo que pide la operación.')).toBe(true);
  });

  // Solo el `pattern` directo; los escapes por `$ref` y `__proto__` están en `domain/auditoria.spec.ts`.
  it('un `pattern` directo hecho para colgar el proceso no se evalúa', () => {
    const malicioso = { type: 'object', properties: { t: { type: 'string', pattern: '^(a+)+$' } } };
    const inicio = Date.now();
    expect(validarArgumentos(v, malicioso, { t: `${'a'.repeat(40)}!` })).toEqual({ ok: true });
    expect(Date.now() - inicio).toBeLessThan(500);
  });

  it('rechaza argumentos demasiado grandes y esquemas no aceptados sin lanzar', () => {
    expect(validarArgumentos(v, { type: 'object' }, { x: 'y'.repeat(300_000) })).toEqual({ ok: false, error: 'Los datos son demasiado grandes para la operación.' });
    const r = validarArgumentos(v, { type: 'object', $ref: 'https://malo/x' }, {});
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toContain('referencia_no_admitida');
  });
});
