import { describe, expect, it } from 'vitest';
import { coberturaDePagos, finDeMes, periodoPorPagar, periodoQueContiene, periodosSePisan, sumarDias, textoDePeriodo } from './periodo-de-pago.js';

describe('periodoQueContiene', () => {
  it('semana: de lunes a domingo, también cruzando mes y año', () => {
    expect(periodoQueContiene('semanal', '2026-12-16')).toEqual({ desde: '2026-12-14', hasta: '2026-12-20' }); // miércoles
    expect(periodoQueContiene('semanal', '2026-12-14')).toEqual({ desde: '2026-12-14', hasta: '2026-12-20' }); // lunes
    expect(periodoQueContiene('semanal', '2026-12-20')).toEqual({ desde: '2026-12-14', hasta: '2026-12-20' }); // domingo
    expect(periodoQueContiene('semanal', '2027-01-01')).toEqual({ desde: '2026-12-28', hasta: '2027-01-03' });
  });
  it('quincena: del 1 al 15 y del 16 a fin de mes (28, 29, 30 o 31)', () => {
    expect(periodoQueContiene('quincenal', '2026-12-15')).toEqual({ desde: '2026-12-01', hasta: '2026-12-15' });
    expect(periodoQueContiene('quincenal', '2026-12-16')).toEqual({ desde: '2026-12-16', hasta: '2026-12-31' });
    expect(periodoQueContiene('quincenal', '2027-02-20')).toEqual({ desde: '2027-02-16', hasta: '2027-02-28' });
    expect(periodoQueContiene('quincenal', '2028-02-29')).toEqual({ desde: '2028-02-16', hasta: '2028-02-29' }); // bisiesto
  });
  it('mes: calendario', () => {
    expect(periodoQueContiene('mensual', '2026-11-30')).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' });
    expect(periodoQueContiene('mensual', '2028-02-10')).toEqual({ desde: '2028-02-01', hasta: '2028-02-29' });
  });
  it('fechas: sumar días y fin de mes', () => {
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01');
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28');
    expect(finDeMes('2026-04-10')).toBe('2026-04-30');
  });
});

describe('periodoPorPagar', () => {
  const base = { tipo: 'semanal' as const, controlDesde: '2026-12-16' };
  it('sin pagos: toca el período del día en que se fijó el primer acuerdo, entero', () => {
    expect(periodoPorPagar({ ...base, hoy: '2026-12-19', ultimoPagadoHasta: null })).toEqual({ periodo: { desde: '2026-12-14', hasta: '2026-12-20' }, alDia: false, atrasado: false, recortado: false });
  });
  it('si ese período ya terminó y no se pagó, está atrasado y no salta al siguiente', () => {
    expect(periodoPorPagar({ ...base, hoy: '2026-12-22', ultimoPagadoHasta: null })).toEqual({ periodo: { desde: '2026-12-14', hasta: '2026-12-20' }, alDia: false, atrasado: true, recortado: false });
  });
  it('pagado el período en curso: al día', () => {
    expect(periodoPorPagar({ ...base, hoy: '2026-12-19', ultimoPagadoHasta: '2026-12-20' })).toEqual({ periodo: { desde: '2026-12-14', hasta: '2026-12-20' }, alDia: true, atrasado: false, recortado: false });
  });
  it('pagada la semana pasada: toca la que está en curso', () => {
    expect(periodoPorPagar({ ...base, hoy: '2026-12-23', ultimoPagadoHasta: '2026-12-20' })).toEqual({ periodo: { desde: '2026-12-21', hasta: '2026-12-27' }, alDia: false, atrasado: false, recortado: false });
  });
  it('con dos semanas sin pagar toca la más antigua primero', () => {
    expect(periodoPorPagar({ ...base, hoy: '2027-01-06', ultimoPagadoHasta: '2026-12-20' }).periodo).toEqual({ desde: '2026-12-21', hasta: '2026-12-27' });
  });
  it('si el último pago cortó un período a la mitad, el siguiente empieza al día siguiente (no se pisan)', () => {
    const r = periodoPorPagar({ tipo: 'mensual', controlDesde: '2026-12-01', hoy: '2026-12-28', ultimoPagadoHasta: '2026-12-13' });
    expect(r.periodo).toEqual({ desde: '2026-12-14', hasta: '2026-12-31' });
    expect(r.recortado).toBe(true);
  });
  it('al cambiar cada cuánto se le paga, el primer período queda recortado: no vale el monto completo', () => {
    // Se le pagaba por semana (hasta el domingo 20) y ahora por mes: lo que toca es del 21 al 31, no diciembre entero.
    expect(periodoPorPagar({ tipo: 'mensual', controlDesde: '2026-11-02', hoy: '2026-12-28', ultimoPagadoHasta: '2026-12-20' })).toEqual({ periodo: { desde: '2026-12-21', hasta: '2026-12-31' }, alDia: false, atrasado: false, recortado: true });
    // De quincena (pagado hasta el 15) a semana: del miércoles 16 al domingo 20.
    expect(periodoPorPagar({ tipo: 'semanal', controlDesde: '2026-11-02', hoy: '2026-12-18', ultimoPagadoHasta: '2026-12-15' })).toMatchObject({ periodo: { desde: '2026-12-16', hasta: '2026-12-20' }, recortado: true });
    // El período siguiente ya vuelve a ser entero.
    expect(periodoPorPagar({ tipo: 'mensual', controlDesde: '2026-11-02', hoy: '2027-01-10', ultimoPagadoHasta: '2026-12-31' })).toMatchObject({ periodo: { desde: '2027-01-01', hasta: '2027-01-31' }, recortado: false });
  });
  it('si más adelante ya hay un período pagado, termina la víspera', () => {
    const entero = periodoPorPagar({ ...base, hoy: '2027-01-06', ultimoPagadoHasta: '2026-12-20', siguientePagadoDesde: '2026-12-28' });
    expect(entero).toEqual({ periodo: { desde: '2026-12-21', hasta: '2026-12-27' }, alDia: false, atrasado: true, recortado: false });
    const cortado = periodoPorPagar({ ...base, hoy: '2027-01-06', ultimoPagadoHasta: '2026-12-20', siguientePagadoDesde: '2026-12-25' });
    expect(cortado).toEqual({ periodo: { desde: '2026-12-21', hasta: '2026-12-24' }, alDia: false, atrasado: true, recortado: true });
  });
});

describe('coberturaDePagos', () => {
  const s1 = { desde: '2026-12-07', hasta: '2026-12-13' };
  const s2 = { desde: '2026-12-14', hasta: '2026-12-20' };
  const s3 = { desde: '2026-12-21', hasta: '2026-12-27' };
  const base = { controlDesde: '2026-12-07', ventanaDesde: '2025-11-01', ultimoPagadoHasta: null };
  it('pagos seguidos: pagado hasta el último, sin huecos', () => {
    expect(coberturaDePagos({ ...base, pagados: [s3, s1, s2] })).toEqual({ pagadoHasta: '2026-12-27', siguientePagadoDesde: null });
  });
  it('un pago anulado en medio deja un hueco: vuelve a tocar ese período, no el que sigue al último', () => {
    const c = coberturaDePagos({ ...base, pagados: [s1, s3] });
    expect(c).toEqual({ pagadoHasta: '2026-12-13', siguientePagadoDesde: '2026-12-21' });
    expect(periodoPorPagar({ tipo: 'semanal', hoy: '2026-12-30', controlDesde: base.controlDesde, ultimoPagadoHasta: c.pagadoHasta, siguientePagadoDesde: c.siguientePagadoDesde }))
      .toEqual({ periodo: s2, alDia: false, atrasado: true, recortado: false });
  });
  it('anulado el primero: nada pagado todavía y el siguiente pagado pone el tope', () => {
    expect(coberturaDePagos({ ...base, pagados: [s2, s3] })).toEqual({ pagadoHasta: null, siguientePagadoDesde: '2026-12-14' });
  });
  it('sin pagos en la ventana: vale el último día pagado que se conozca', () => {
    expect(coberturaDePagos({ ...base, pagados: [] })).toEqual({ pagadoHasta: null, siguientePagadoDesde: null });
    expect(coberturaDePagos({ ...base, pagados: [], ultimoPagadoHasta: '2025-06-30' })).toEqual({ pagadoHasta: '2025-06-30', siguientePagadoDesde: null });
  });
  it('si la cuenta empezó antes de la ventana, lo anterior al primer pago leído se da por pagado', () => {
    expect(coberturaDePagos({ controlDesde: '2024-01-01', ventanaDesde: '2026-12-01', ultimoPagadoHasta: null, pagados: [s1, s2] })).toEqual({ pagadoHasta: '2026-12-20', siguientePagadoDesde: null });
    expect(coberturaDePagos({ controlDesde: '2024-01-01', ventanaDesde: '2026-12-01', ultimoPagadoHasta: null, pagados: [s1, s3] })).toEqual({ pagadoHasta: '2026-12-13', siguientePagadoDesde: '2026-12-21' });
  });
  it('un pago de días anteriores al acuerdo también cuenta: lo siguiente empieza al día siguiente, sin pisarlo', () => {
    // La cuenta se lleva desde el 16, pero ya se le había pagado del 14 al 15.
    const c = coberturaDePagos({ ...base, controlDesde: '2026-12-16', pagados: [{ desde: '2026-12-14', hasta: '2026-12-15' }] });
    expect(c).toEqual({ pagadoHasta: '2026-12-15', siguientePagadoDesde: null });
    expect(periodoPorPagar({ tipo: 'semanal', hoy: '2026-12-18', controlDesde: '2026-12-16', ultimoPagadoHasta: c.pagadoHasta }).periodo).toEqual({ desde: '2026-12-16', hasta: '2026-12-20' });
  });
  it('períodos pagados que se pisan o se repiten no abren huecos falsos', () => {
    expect(coberturaDePagos({ ...base, pagados: [s1, { desde: '2026-12-10', hasta: '2026-12-20' }, s3] })).toEqual({ pagadoHasta: '2026-12-27', siguientePagadoDesde: null });
  });
});

describe('periodosSePisan y textoDePeriodo', () => {
  it('extremos incluidos', () => {
    expect(periodosSePisan({ desde: '2026-12-14', hasta: '2026-12-20' }, { desde: '2026-12-20', hasta: '2026-12-26' })).toBe(true);
    expect(periodosSePisan({ desde: '2026-12-14', hasta: '2026-12-20' }, { desde: '2026-12-21', hasta: '2026-12-27' })).toBe(false);
  });
  it('texto corto para los mensajes', () => {
    expect(textoDePeriodo({ desde: '2026-12-14', hasta: '2026-12-20' })).toBe('14 al 20 dic');
    expect(textoDePeriodo({ desde: '2026-12-28', hasta: '2027-01-03' })).toBe('28 dic al 3 ene');
    expect(textoDePeriodo({ desde: '2026-12-05', hasta: '2026-12-05' })).toBe('5 dic');
  });
});
