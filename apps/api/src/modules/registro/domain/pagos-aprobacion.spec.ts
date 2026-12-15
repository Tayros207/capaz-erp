import { describe, expect, it } from 'vitest';
import { aprobacionesNecesarias, evaluarAprobacion, type DatosDeAprobacion } from './pagos-aprobacion.js';
import { limitesIniciales } from './pagos-limites.js';

const datos = (extra: { pago?: Partial<DatosDeAprobacion['pago']> } & Partial<Omit<DatosDeAprobacion, 'pago'>> = {}): DatosDeAprobacion => ({
  pago: { estado: 'pendiente', montoCentimos: 20_000, moneda: 'PEN', creadoPor: 'ana', aprobadores: [], proveedorId: 'p1', ...extra.pago },
  aprobador: 'beto',
  limites: limitesIniciales(),
  unSoloUsuario: false,
  comprometidoDelDiaCentimos: 0,
  cuenta: { id: 'c1', proveedorId: 'p1', moneda: 'PEN', estado: 'verificada' },
  ...(({ pago: _p, ...resto }) => resto)(extra),
});

describe('aprobar un pago (§5.2)', () => {
  it('bajo el umbral basta una persona distinta de quien lo programó', () => {
    expect(evaluarAprobacion(datos())).toEqual({ ok: true, aprobadores: ['beto'], estado: 'aprobado', necesarias: 1, faltan: 0 });
  });

  it('quien programó no aprueba', () => {
    expect(evaluarAprobacion(datos({ aprobador: 'ana' }))).toMatchObject({ ok: false, codigo: 'sin_permiso' });
  });

  it('en el modo de un solo usuario sí aprueba lo suyo', () => {
    expect(evaluarAprobacion(datos({ aprobador: 'ana', unSoloUsuario: true }))).toMatchObject({ ok: true, estado: 'aprobado' });
  });

  it('un pago que no está pendiente no se aprueba', () => {
    for (const estado of ['aprobado', 'en_lote', 'pagado', 'rechazado', 'anulado'] as const) {
      expect(evaluarAprobacion(datos({ pago: { estado, aprobadores: [] } })), estado).toMatchObject({ ok: false, codigo: 'conflicto' });
    }
  });

  it('la cuenta debe servir', () => {
    expect(evaluarAprobacion(datos({ cuenta: null })).ok).toBe(false);
    expect(evaluarAprobacion(datos({ cuenta: { id: 'c1', proveedorId: 'p1', moneda: 'PEN', estado: 'pendiente' } })).ok).toBe(false);
    expect(evaluarAprobacion(datos({ cuenta: { id: 'c9', proveedorId: 'p2', moneda: 'PEN', estado: 'verificada' } })).ok).toBe(false);
  });
});

describe('segunda aprobación (D8)', () => {
  const grande = { montoCentimos: 50_000 };

  it('desde el umbral hacen falta dos personas distintas', () => {
    const primera = evaluarAprobacion(datos({ pago: grande }));
    expect(primera).toEqual({ ok: true, aprobadores: ['beto'], estado: 'pendiente', necesarias: 2, faltan: 1 });
    const segunda = evaluarAprobacion(datos({ pago: { ...grande, aprobadores: ['beto'] }, aprobador: 'carla' }));
    expect(segunda).toEqual({ ok: true, aprobadores: ['beto', 'carla'], estado: 'aprobado', necesarias: 2, faltan: 0 });
  });

  it('la misma persona no aprueba dos veces', () => {
    expect(evaluarAprobacion(datos({ pago: { ...grande, aprobadores: ['beto'] } }))).toMatchObject({ ok: false, codigo: 'conflicto' });
  });

  it('el creador tampoco es el segundo aprobador', () => {
    expect(evaluarAprobacion(datos({ pago: { ...grande, aprobadores: ['beto'] }, aprobador: 'ana' }))).toMatchObject({ ok: false, codigo: 'sin_permiso' });
  });

  it('en el modo de un solo usuario no se exige la segunda', () => {
    expect(evaluarAprobacion(datos({ pago: grande, aprobador: 'ana', unSoloUsuario: true }))).toMatchObject({ ok: true, estado: 'aprobado', necesarias: 1 });
    expect(aprobacionesNecesarias(50_000, limitesIniciales(), true)).toBe(1);
    expect(aprobacionesNecesarias(49_999, limitesIniciales(), false)).toBe(1);
    expect(aprobacionesNecesarias(50_000, limitesIniciales(), false)).toBe(2);
  });
});

describe('los topes se cumplen siempre', () => {
  it('sobre el máximo por pago no se aprueba, ni en el modo de un solo usuario', () => {
    const d = datos({ pago: { montoCentimos: 100_001 }, unSoloUsuario: true, aprobador: 'ana' });
    expect(evaluarAprobacion(d)).toMatchObject({ ok: false, codigo: 'conflicto' });
    expect(evaluarAprobacion(datos({ pago: { montoCentimos: 100_001 } })).ok).toBe(false);
  });

  it('el pago igual al máximo pasa con dos aprobadores', () => {
    expect(evaluarAprobacion(datos({ pago: { montoCentimos: 100_000 } }))).toMatchObject({ ok: true, estado: 'pendiente', faltan: 1 });
  });

  it('el tope por día se comprueba al completar la ronda, también en el modo de un solo usuario', () => {
    const pasado = { comprometidoDelDiaCentimos: 290_000, pago: { montoCentimos: 20_000 } };
    expect(evaluarAprobacion(datos(pasado))).toMatchObject({ ok: false, codigo: 'conflicto' });
    expect(evaluarAprobacion(datos({ ...pasado, unSoloUsuario: true, aprobador: 'ana' })).ok).toBe(false);
    expect(evaluarAprobacion(datos({ comprometidoDelDiaCentimos: 280_000, pago: { montoCentimos: 20_000 } })).ok).toBe(true);
  });

  it('la primera de dos aprobaciones no gasta el tope del día', () => {
    const r = evaluarAprobacion(datos({ comprometidoDelDiaCentimos: 290_000, pago: { montoCentimos: 50_000 } }));
    expect(r).toMatchObject({ ok: true, estado: 'pendiente' });
  });

  it('con límites subidos, lo que antes no cabía cabe', () => {
    const limites = { maxPorPagoCentimos: 500_000, maxPorDiaCentimos: 900_000, segundaAprobacionDesdeCentimos: 400_000 };
    expect(evaluarAprobacion(datos({ pago: { montoCentimos: 300_000 }, limites }))).toMatchObject({ ok: true, estado: 'aprobado', necesarias: 1 });
  });
});
