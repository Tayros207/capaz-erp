import { describe, expect, it } from 'vitest';
import { calcularFila, compararFilas, contarAsistencia, type EntradaDeFila } from './filas-de-pago.js';

const entrada = (extra: Partial<EntradaDeFila> = {}): EntradaDeFila => ({
  hoy: '2026-12-19',
  acuerdo: { periodo: 'semanal', montoCentimos: 35_000 },
  controlDesde: '2026-12-15',
  ultimoPagadoHasta: null,
  pagos: [],
  adelantos: [],
  marcas: [],
  ...extra,
});
const semana = { desde: '2026-12-14', hasta: '2026-12-20' };

describe('calcularFila', () => {
  it('sin acuerdo no propone nada', () => {
    expect(calcularFila(entrada({ acuerdo: null, controlDesde: null }))).toMatchObject({ situacion: 'sin_acuerdo', periodo: null, propuesta: null, porPagarCentimos: null });
  });
  it('propone lo que le toca menos sus adelantos, y cuenta la asistencia del período', () => {
    const f = calcularFila(entrada({
      adelantos: [{ id: 'a1', fecha: '2026-12-10', saldoCentimos: 60_000, cuotaCentimos: 15_000 }, { id: 'a2', fecha: '2026-12-16', saldoCentimos: 5_000, cuotaCentimos: null }],
      marcas: [{ fecha: '2026-12-14', estado: 'presente' }, { fecha: '2026-12-15', estado: 'falta' }, { fecha: '2026-12-10', estado: 'falta' }, { fecha: '2026-12-16', estado: 'tardanza' }],
    }));
    expect(f).toMatchObject({ situacion: 'por_pagar', periodo: semana, pagoId: null, porPagarCentimos: 15_000 });
    expect(f.propuesta).toMatchObject({ baseCentimos: 35_000, aPagarCentimos: 15_000 });
    expect(f.propuesta!.descuentos.map((d) => [d.id, d.montoCentimos])).toEqual([['a1', 15_000], ['a2', 5_000]]);
    expect(f.asistencia).toEqual({ presentes: 1, tardanzas: 1, faltas: 1, permisos: 0, descansos: 0 });
  });
  it('sugiere el descuento por faltas solo si el acuerdo dice cuánto, y no lo aplica', () => {
    const marcas = [{ fecha: '2026-12-15', estado: 'falta' }, { fecha: '2026-12-16', estado: 'falta' }];
    const con = calcularFila(entrada({ acuerdo: { periodo: 'semanal', montoCentimos: 35_000, porFaltaCentimos: 5_000 }, marcas }));
    expect(con.faltaSugerida).toEqual({ faltas: 2, montoCentimos: 10_000 });
    expect(con.propuesta).toMatchObject({ aPagarCentimos: 35_000, descuentos: [] });
    expect(calcularFila(entrada({ marcas })).faltaSugerida).toBeNull();
    // Con un pago ya guardado no se sugiere nada: la cuenta ya está hecha.
    const guardado = calcularFila(entrada({ acuerdo: { periodo: 'semanal', montoCentimos: 35_000, porFaltaCentimos: 5_000 }, marcas, pagos: [{ id: 'p1', estado: 'pendiente', periodoDesde: semana.desde, periodoHasta: semana.hasta, aPagarCentimos: 35_000 }] }));
    expect(guardado.faltaSugerida).toBeNull();
  });
  it('un adelanto en pausa no entra en la propuesta, pero queda a la mano', () => {
    const f = calcularFila(entrada({ adelantos: [{ id: 'a1', fecha: '2026-12-10', saldoCentimos: 6_000, cuotaCentimos: null, pausado: true }] }));
    expect(f.propuesta).toMatchObject({ aPagarCentimos: 35_000, descuentos: [] });
    expect(f.adelantos.map((d) => [d.id, d.montoCentimos])).toEqual([['a1', 0]]);
  });
  it('un adelanto que ya no entra queda listado con 0 pero fuera de la propuesta', () => {
    const f = calcularFila(entrada({ acuerdo: { periodo: 'semanal', montoCentimos: 10_000 }, adelantos: [{ id: 'a1', fecha: '2026-12-01', saldoCentimos: 10_000, cuotaCentimos: null }, { id: 'a2', fecha: '2026-12-02', saldoCentimos: 3_000, cuotaCentimos: null }] }));
    expect(f.propuesta!.descuentos.map((d) => d.id)).toEqual(['a1']);
    expect(f.adelantos.map((d) => [d.id, d.montoCentimos])).toEqual([['a1', 10_000], ['a2', 0]]);
    expect(f.porPagarCentimos).toBe(0);
  });
  it('un pago ya guardado por pagar manda sobre la propuesta; si su período ya pasó, está atrasado', () => {
    const guardado = { id: 'p1', estado: 'pendiente' as const, periodoDesde: '2026-12-14', periodoHasta: '2026-12-20', aPagarCentimos: 30_000 };
    expect(calcularFila(entrada({ pagos: [guardado] }))).toMatchObject({ situacion: 'por_pagar', pagoId: 'p1', propuesta: null, porPagarCentimos: 30_000 });
    expect(calcularFila(entrada({ hoy: '2026-12-22', pagos: [guardado] })).situacion).toBe('atrasado');
  });
  it('período recortado (cambió la frecuencia): se marca y no propone el sueldo completo como «por pagar» ni sugiere faltas', () => {
    const f = calcularFila(entrada({ hoy: '2026-12-28', acuerdo: { periodo: 'mensual', montoCentimos: 150_000, porFaltaCentimos: 5_000 }, controlDesde: '2026-11-02', ultimoPagadoHasta: '2026-12-20', marcas: [{ fecha: '2026-12-22', estado: 'falta' }], adelantos: [{ id: 'a1', fecha: '2026-12-10', saldoCentimos: 6_000, cuotaCentimos: null }] }));
    expect(f.adelantos.map((d) => [d.id, d.montoCentimos])).toEqual([['a1', 0]]);
    expect(f).toMatchObject({ situacion: 'por_pagar', periodo: { desde: '2026-12-21', hasta: '2026-12-31' }, periodoRecortado: true, propuesta: null, porPagarCentimos: null, faltaSugerida: null });
    // Con el pago ya preparado (alguien escribió el monto) deja de faltar: manda el pago.
    const guardado = { id: 'p1', estado: 'pendiente' as const, periodoDesde: '2026-12-21', periodoHasta: '2026-12-31', aPagarCentimos: 55_000 };
    expect(calcularFila(entrada({ hoy: '2026-12-28', acuerdo: { periodo: 'mensual', montoCentimos: 150_000 }, controlDesde: '2026-11-02', ultimoPagadoHasta: '2026-12-20', pagos: [guardado] }))).toMatchObject({ pagoId: 'p1', porPagarCentimos: 55_000 });
    expect(calcularFila(entrada())).toMatchObject({ periodoRecortado: false, porPagarCentimos: 35_000 });
  });
  it('con un período ya pagado más adelante, el que toca termina la víspera', () => {
    const f = calcularFila(entrada({ hoy: '2026-12-30', controlDesde: '2026-12-07', ultimoPagadoHasta: '2026-12-13', siguientePagadoDesde: '2026-12-21' }));
    expect(f).toMatchObject({ situacion: 'atrasado', periodo: semana, periodoRecortado: false, porPagarCentimos: 35_000 });
  });
  it('al día: muestra su último pago, sin nada por pagar', () => {
    const pagado = { id: 'p2', estado: 'pagado' as const, periodoDesde: '2026-12-14', periodoHasta: '2026-12-20', aPagarCentimos: 35_000 };
    expect(calcularFila(entrada({ ultimoPagadoHasta: '2026-12-20', pagos: [pagado] }))).toMatchObject({ situacion: 'pagado', pagoId: 'p2', periodo: semana, porPagarCentimos: null });
  });
  it('una semana sin pagar ya terminada: atrasado', () => {
    expect(calcularFila(entrada({ hoy: '2026-12-22' }))).toMatchObject({ situacion: 'atrasado', periodo: semana });
  });
});

describe('contarAsistencia y orden', () => {
  it('cuenta solo las marcas dentro del período', () => {
    expect(contarAsistencia([{ fecha: '2026-12-13', estado: 'falta' }, { fecha: '2026-12-20', estado: 'descanso' }, { fecha: '2026-12-18', estado: 'permiso' }], semana)).toEqual({ presentes: 0, tardanzas: 0, faltas: 0, permisos: 1, descansos: 1 });
  });
  it('atrasados, por pagar, sin acuerdo y pagados; dentro, por nombre', () => {
    const filas = [{ situacion: 'pagado' as const, nombre: 'Ana' }, { situacion: 'por_pagar' as const, nombre: 'Zoe' }, { situacion: 'atrasado' as const, nombre: 'Luis' }, { situacion: 'por_pagar' as const, nombre: 'Álvaro' }, { situacion: 'sin_acuerdo' as const, nombre: 'Beto' }];
    expect(filas.sort(compararFilas).map((f) => f.nombre)).toEqual(['Luis', 'Álvaro', 'Zoe', 'Beto', 'Ana']);
  });
});
