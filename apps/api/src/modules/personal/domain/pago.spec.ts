import { describe, expect, it } from 'vitest';
import { codigoDePagoAlPersonal, comprobarFechaDePago, comprobarLineas, esDescontable, ordenarLineas, proponerDescuentos, puedeAnularse, puedeDescartarse, puedePagarse, saldoDeAdelanto, situacionDeAdelanto, sugerirDescuentoPorFaltas, totalesDelPago, type DatosDeSaldo, type LineaDePago } from './pago.js';

const linea = (clase: LineaDePago['clase'], montoCentimos: number, adelantoId: string | null = null): LineaDePago => ({ clase, montoCentimos, descripcion: null, adelantoId });
const adelanto = (extra: Partial<DatosDeSaldo> = {}): DatosDeSaldo => ({ estado: 'registrado', montoCentimos: 60_000, descontadoCentimos: 0, saldado: false, anteriorSinConfirmar: false, ...extra });

describe('código y totales', () => {
  it('PP-año-número con cuatro cifras', () => {
    expect(codigoDePagoAlPersonal(2026, 7)).toBe('PP-2026-0007');
    expect(codigoDePagoAlPersonal(2026, 12_345)).toBe('PP-2026-12345');
    expect(() => codigoDePagoAlPersonal(2026, 0)).toThrow(RangeError);
  });
  it('lo que le toca, más extras, menos descuentos', () => {
    expect(totalesDelPago(35_000, [linea('bono', 5_000), linea('adelanto', 15_000, 'a1'), linea('falta', 2_000)])).toEqual({ extrasCentimos: 5_000, descuentosCentimos: 17_000, aPagarCentimos: 23_000 });
    expect(totalesDelPago(0, [])).toEqual({ extrasCentimos: 0, descuentosCentimos: 0, aPagarCentimos: 0 });
  });
  it('ordena: extras primero, descuentos después, con su tipo', () => {
    expect(ordenarLineas([linea('falta', 1), linea('bono', 2), linea('adelanto', 3, 'a1')]).map((l) => [l.orden, l.tipo, l.clase])).toEqual([[0, 'extra', 'bono'], [1, 'descuento', 'falta'], [2, 'descuento', 'adelanto']]);
  });
  it('rechaza un pago en negativo o el mismo adelanto dos veces', () => {
    expect(comprobarLineas(10_000, [linea('otro_descuento', 10_001)])).toMatchObject({ ok: false });
    expect(comprobarLineas(10_000, [linea('otro_descuento', 10_000)])).toEqual({ ok: true });
    expect(comprobarLineas(10_000, [linea('adelanto', 100, 'a1'), linea('adelanto', 100, 'a1')])).toMatchObject({ ok: false });
  });
});

describe('proponerDescuentos', () => {
  it('sin cuota descuenta el saldo entero; con cuota, la cuota', () => {
    expect(proponerDescuentos(35_000, [{ id: 'a', fecha: '2026-12-01', saldoCentimos: 5_000, cuotaCentimos: null }, { id: 'b', fecha: '2026-12-02', saldoCentimos: 60_000, cuotaCentimos: 15_000 }]).map((d) => d.montoCentimos)).toEqual([5_000, 15_000]);
  });
  it('la última cuota es lo que quede de saldo', () => {
    expect(proponerDescuentos(35_000, [{ id: 'a', fecha: '2026-12-01', saldoCentimos: 4_000, cuotaCentimos: 15_000 }])[0]!.montoCentimos).toBe(4_000);
  });
  it('del más antiguo al más nuevo, sin dejar el pago en negativo: lo que no entra queda en cero', () => {
    const r = proponerDescuentos(20_000, [{ id: 'nuevo', fecha: '2026-12-10', saldoCentimos: 15_000, cuotaCentimos: null }, { id: 'viejo', fecha: '2026-12-01', saldoCentimos: 12_000, cuotaCentimos: null }]);
    expect(r.map((d) => [d.id, d.montoCentimos])).toEqual([['viejo', 12_000], ['nuevo', 8_000]]);
    expect(proponerDescuentos(0, [{ id: 'a', fecha: '2026-12-01', saldoCentimos: 5_000, cuotaCentimos: null }])[0]!.montoCentimos).toBe(0);
  });
  it('ignora los que ya no tienen saldo', () => {
    expect(proponerDescuentos(10_000, [{ id: 'a', fecha: '2026-12-01', saldoCentimos: 0, cuotaCentimos: null }])).toEqual([]);
  });
  it('uno en pausa sigue en la lista con 0 y no le quita sitio al siguiente', () => {
    const r = proponerDescuentos(10_000, [{ id: 'pausado', fecha: '2026-12-01', saldoCentimos: 8_000, cuotaCentimos: null, pausado: true }, { id: 'otro', fecha: '2026-12-02', saldoCentimos: 9_000, cuotaCentimos: null }]);
    expect(r.map((d) => [d.id, d.montoCentimos])).toEqual([['pausado', 0], ['otro', 9_000]]);
  });
});

describe('sugerirDescuentoPorFaltas', () => {
  it('faltas por lo que el negocio dijo que descuenta por cada una', () => {
    expect(sugerirDescuentoPorFaltas(2, 5_000, 35_000)).toEqual({ faltas: 2, montoCentimos: 10_000 });
  });
  it('nunca más de lo que queda por entregar', () => {
    expect(sugerirDescuentoPorFaltas(3, 5_000, 12_000)).toEqual({ faltas: 3, montoCentimos: 12_000 });
  });
  it('sin faltas, sin monto fijado o sin de dónde: no sugiere nada', () => {
    expect(sugerirDescuentoPorFaltas(0, 5_000, 35_000)).toBeNull();
    expect(sugerirDescuentoPorFaltas(2, null, 35_000)).toBeNull();
    expect(sugerirDescuentoPorFaltas(2, 5_000, 0)).toBeNull();
  });
});

describe('saldo y situación del adelanto', () => {
  it('saldo: monto menos lo descontado; cero si está anulado o saldado', () => {
    expect(saldoDeAdelanto(adelanto({ descontadoCentimos: 15_000 }))).toBe(45_000);
    expect(saldoDeAdelanto(adelanto({ estado: 'anulado' }))).toBe(0);
    expect(saldoDeAdelanto(adelanto({ saldado: true }))).toBe(0);
  });
  it('situación', () => {
    expect(situacionDeAdelanto(adelanto())).toBe('por_descontar');
    expect(situacionDeAdelanto(adelanto({ descontadoCentimos: 1 }))).toBe('descontando');
    expect(situacionDeAdelanto(adelanto({ descontadoCentimos: 60_000 }))).toBe('descontado');
    expect(situacionDeAdelanto(adelanto({ anteriorSinConfirmar: true }))).toBe('por_confirmar');
    expect(situacionDeAdelanto(adelanto({ saldado: true, anteriorSinConfirmar: true }))).toBe('saldado');
    expect(situacionDeAdelanto(adelanto({ estado: 'anulado' }))).toBe('anulado');
  });
  it('un adelanto anterior sin confirmar NUNCA es descontable', () => {
    expect(esDescontable(adelanto())).toBe(true);
    expect(esDescontable(adelanto({ anteriorSinConfirmar: true }))).toBe(false);
    expect(esDescontable(adelanto({ saldado: true }))).toBe(false);
    expect(esDescontable(adelanto({ estado: 'anulado' }))).toBe(false);
    expect(esDescontable(adelanto({ descontadoCentimos: 60_000 }))).toBe(false);
  });
});

describe('estados y fecha', () => {
  it('solo un pago por pagar se paga o se descarta; solo uno pagado se anula', () => {
    expect(puedePagarse('pendiente')).toEqual({ ok: true });
    expect(puedePagarse('pagado')).toMatchObject({ ok: false });
    expect(puedePagarse('anulado')).toMatchObject({ ok: false });
    expect(puedeDescartarse('pendiente')).toEqual({ ok: true });
    expect(puedeDescartarse('pagado')).toMatchObject({ ok: false });
    expect(puedeAnularse('pagado')).toEqual({ ok: true });
    expect(puedeAnularse('pendiente')).toMatchObject({ ok: false });
    expect(puedeAnularse('anulado')).toMatchObject({ ok: false });
  });
  it('la fecha de pago no puede ser futura', () => {
    expect(comprobarFechaDePago('2026-12-19', '2026-12-19')).toEqual({ ok: true });
    expect(comprobarFechaDePago('2026-12-20', '2026-12-19')).toMatchObject({ ok: false });
  });
});
