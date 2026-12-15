import { describe, expect, it } from 'vitest';
import { limitesIniciales } from './pagos-limites.js';
import { evaluarArmado, evaluarExportacion, loteAdmiteCambios, puedeAnularseElLote, puedeMarcarseFallido, puedeMarcarsePagado, puedeSacarseDelLote, revisarLoteTrasCambio, type PagoParaArmar } from './pagos-lotes.js';

const L = limitesIniciales();
const pago = (c: Partial<PagoParaArmar> = {}): PagoParaArmar => ({
  codigo: 'PAG-2026-0001',
  estado: 'aprobado',
  montoCentimos: 50_000,
  moneda: 'PEN',
  proveedorId: 'p1',
  deudaEstado: 'pendiente',
  deudaTipo: 'por_pagar',
  cuenta: { id: 'c1', proveedorId: 'p1', moneda: 'PEN', estado: 'verificada' },
  ...c,
});

describe('armar un lote', () => {
  it('acepta pagos aprobados de una moneda y suma el total', () => {
    expect(evaluarArmado({ pagos: [pago(), pago({ codigo: 'PAG-2026-0002', montoCentimos: 25_000 })], limites: L, comprometidoEnLotesDelDiaCentimos: 0 })).toEqual({ ok: true, moneda: 'PEN', totalCentimos: 75_000 });
  });

  it('exige al menos un pago y una sola moneda', () => {
    expect(evaluarArmado({ pagos: [], limites: L, comprometidoEnLotesDelDiaCentimos: 0 }).ok).toBe(false);
    const r = evaluarArmado({ pagos: [pago(), pago({ moneda: 'USD', cuenta: { id: 'c2', proveedorId: 'p1', moneda: 'USD', estado: 'verificada' } })], limites: L, comprometidoEnLotesDelDiaCentimos: 0 });
    expect(r).toMatchObject({ ok: false, codigo: 'conflicto' });
    expect(r.ok ? '' : r.mensaje).toContain('una sola moneda');
  });

  it('rechaza un pago que no está aprobado, con su código', () => {
    const r = evaluarArmado({ pagos: [pago({ estado: 'pendiente' })], limites: L, comprometidoEnLotesDelDiaCentimos: 0 });
    expect(r.ok ? '' : r.mensaje).toContain('PAG-2026-0001 está pendiente');
  });

  it('vuelve a comprobar la cuenta: inactiva, de otro proveedor o ausente', () => {
    for (const cuenta of [{ id: 'c1', proveedorId: 'p1', moneda: 'PEN' as const, estado: 'inactiva' as const }, { id: 'c1', proveedorId: 'otro', moneda: 'PEN' as const, estado: 'verificada' as const }, null]) {
      expect(evaluarArmado({ pagos: [pago({ cuenta })], limites: L, comprometidoEnLotesDelDiaCentimos: 0 }).ok).toBe(false);
    }
    const r = evaluarArmado({ pagos: [pago({ cuenta: { id: 'c1', proveedorId: 'p1', moneda: 'PEN', estado: 'inactiva' } })], limites: L, comprometidoEnLotesDelDiaCentimos: 0 });
    expect(r.ok ? '' : r.mensaje).toContain('inactiva');
  });

  it('rechaza una deuda anulada o pagada', () => {
    expect(evaluarArmado({ pagos: [pago({ deudaEstado: 'anulada' })], limites: L, comprometidoEnLotesDelDiaCentimos: 0 }).ok).toBe(false);
    expect(evaluarArmado({ pagos: [pago({ deudaEstado: 'pagada' })], limites: L, comprometidoEnLotesDelDiaCentimos: 0 }).ok).toBe(false);
  });

  it('el tope por día cuenta lo que ya sale hoy por otros lotes', () => {
    const dos = [pago({ montoCentimos: 100_000 }), pago({ codigo: 'PAG-2026-0002', montoCentimos: 100_000 })];
    expect(evaluarArmado({ pagos: dos, limites: L, comprometidoEnLotesDelDiaCentimos: 100_000 }).ok).toBe(true); // 3000 justos
    const r = evaluarArmado({ pagos: dos, limites: L, comprometidoEnLotesDelDiaCentimos: 100_001 });
    expect(r).toMatchObject({ ok: false, codigo: 'conflicto' });
    expect(r.ok ? '' : r.mensaje).toContain('máximo por día');
  });

  it('con muchos problemas nombra los primeros y resume el resto', () => {
    const muchos = Array.from({ length: 8 }, (_, i) => pago({ codigo: `PAG-2026-${String(i + 1).padStart(4, '0')}`, estado: 'pendiente' }));
    const r = evaluarArmado({ pagos: muchos, limites: L, comprometidoEnLotesDelDiaCentimos: 0 });
    expect(r.ok ? '' : r.mensaje).toContain('(y 3 problemas más)');
  });
});

describe('exportar', () => {
  it('vuelve a comprobar cuenta y deuda de pagos que están en lote', () => {
    expect(evaluarExportacion('armado', [pago({ estado: 'en_lote' })]).ok).toBe(true);
    expect(evaluarExportacion('exportado', [pago({ estado: 'en_lote' })]).ok).toBe(true);
    const r = evaluarExportacion('armado', [pago({ estado: 'en_lote', cuenta: { id: 'c1', proveedorId: 'p1', moneda: 'PEN', estado: 'inactiva' } })]);
    expect(r.ok ? '' : r.mensaje).toContain('No se puede exportar el lote');
  });

  it('un lote cerrado, anulado o vacío no se exporta', () => {
    expect(evaluarExportacion('cerrado', [pago({ estado: 'en_lote' })]).ok).toBe(false);
    expect(evaluarExportacion('anulado', [pago({ estado: 'en_lote' })]).ok).toBe(false);
    expect(evaluarExportacion('armado', []).ok).toBe(false);
  });
});

describe('cambios del lote', () => {
  it('solo un lote armado o exportado admite cambios', () => {
    expect(loteAdmiteCambios('armado').ok && loteAdmiteCambios('exportado').ok).toBe(true);
    expect(loteAdmiteCambios('cerrado').ok || loteAdmiteCambios('anulado').ok).toBe(false);
  });

  it('sacar un pago: debe estar en ese lote y sin pagar', () => {
    const lote = { id: 'l1', estado: 'armado' as const };
    expect(puedeSacarseDelLote(lote, { codigo: 'PAG-1', estado: 'en_lote', loteId: 'l1' }).ok).toBe(true);
    expect(puedeSacarseDelLote(lote, { codigo: 'PAG-1', estado: 'en_lote', loteId: 'otro' }).ok).toBe(false);
    expect(puedeSacarseDelLote(lote, { codigo: 'PAG-1', estado: 'pagado', loteId: 'l1' }).ok).toBe(false);
    expect(puedeSacarseDelLote({ id: 'l1', estado: 'cerrado' }, { codigo: 'PAG-1', estado: 'en_lote', loteId: 'l1' }).ok).toBe(false);
  });

  it('anular el lote: solo si ningún pago está pagado', () => {
    expect(puedeAnularseElLote('exportado', 0).ok).toBe(true);
    const r = puedeAnularseElLote('armado', 2);
    expect(r.ok ? '' : r.mensaje).toContain('2 pagos de este lote ya están pagados');
    expect(puedeAnularseElLote('anulado', 0).ok).toBe(false);
  });

  it('un lote sin pagos en lote se cierra si hay pagados y se anula si quedó vacío', () => {
    expect(revisarLoteTrasCambio(2, 1)).toBe('seguir');
    expect(revisarLoteTrasCambio(0, 3)).toBe('cerrar');
    expect(revisarLoteTrasCambio(0, 0)).toBe('anular');
  });
});

describe('pagar y fallar', () => {
  const base = { lote: { id: 'l1', estado: 'exportado' as const }, pago: { codigo: 'PAG-1', estado: 'en_lote' as const, loteId: 'l1', aprobadores: ['ana'] }, pagador: 'beto', unSoloUsuario: false };

  it('paga otra persona, no quien aprobó (D5), salvo el modo de un solo usuario', () => {
    expect(puedeMarcarsePagado(base).ok).toBe(true);
    const mismo = puedeMarcarsePagado({ ...base, pagador: 'ana' });
    expect(mismo).toMatchObject({ ok: false, codigo: 'sin_permiso' });
    expect(puedeMarcarsePagado({ ...base, pagador: 'ana', unSoloUsuario: true }).ok).toBe(true);
  });

  it('solo se paga un pago en lote de un lote vivo', () => {
    expect(puedeMarcarsePagado({ ...base, pago: { ...base.pago, estado: 'pagado' } }).ok).toBe(false);
    expect(puedeMarcarsePagado({ ...base, pago: { ...base.pago, loteId: 'otro' } }).ok).toBe(false);
    expect(puedeMarcarsePagado({ ...base, lote: { id: 'l1', estado: 'cerrado' } }).ok).toBe(false);
  });

  it('un fallido debe estar en lote', () => {
    expect(puedeMarcarseFallido({ estado: 'armado' }, { codigo: 'PAG-1', estado: 'en_lote' }).ok).toBe(true);
    expect(puedeMarcarseFallido({ estado: 'armado' }, { codigo: 'PAG-1', estado: 'aprobado' }).ok).toBe(false);
    expect(puedeMarcarseFallido({ estado: 'anulado' }, { codigo: 'PAG-1', estado: 'en_lote' }).ok).toBe(false);
  });
});
