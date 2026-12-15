import { describe, expect, it } from 'vitest';
import type { CuentaDeProveedorDto } from '@capaz/shared';
import {
  argumentosDeEdicion, argumentosDeProgramar, avisoDeCuentasPorVerificar, cuentasParaElegir, edicionDe, esAvisoDeDuplicado, lineaDeCandidata, montoComprometido, montoPorDefecto,
  pagoDeUnaDeuda, pagoEnBlanco, validarEdicion, validarPago,
} from './logica-programar.ts';

const deuda = { id: 'd1', codigo: 'CXP-2026-0012', contactoId: 'p1', contactoNombre: 'Papelera Lima', concepto: 'Resmas A4', saldoCentimos: 90_000, venceEn: '2026-12-20' };

describe('monto por defecto', () => {
  it('es el saldo menos lo comprometido en pagos vivos de esa deuda', () => {
    const pagos = [
      { deudaId: 'd1', estado: 'pendiente' as const, montoCentimos: 30_000 },
      { deudaId: 'd1', estado: 'en_lote' as const, montoCentimos: 10_000 },
      { deudaId: 'd1', estado: 'anulado' as const, montoCentimos: 99_000 },
      { deudaId: 'd1', estado: 'pagado' as const, montoCentimos: 5_000 },
      { deudaId: 'otra', estado: 'pendiente' as const, montoCentimos: 77_000 },
    ];
    expect(montoComprometido(pagos, 'd1')).toBe(40_000);
    expect(montoPorDefecto(90_000, 40_000)).toBe(50_000);
  });
  it('nunca es negativo', () => {
    expect(montoPorDefecto(10_000, 25_000)).toBe(0);
  });
  it('el formulario de una deuda trae proveedor, concepto, vencimiento y el monto disponible', () => {
    expect(pagoDeUnaDeuda(deuda, 40_000)).toMatchObject({ proveedor: { id: 'p1', nombre: 'Papelera Lima' }, concepto: 'Resmas A4', monto: 50_000, montoPropuesto: 50_000, venceEn: '2026-12-20' });
    expect(pagoDeUnaDeuda(deuda, 90_000).monto).toBeNull();
  });
});

describe('validarPago', () => {
  const hoy = '2026-12-15';
  it('sin deuda exige proveedor, concepto, monto y vencimiento no pasado', () => {
    expect(Object.keys(validarPago(pagoEnBlanco(), hoy, false)).sort()).toEqual(['concepto', 'monto', 'proveedor', 'venceEn']);
    expect(validarPago({ ...pagoEnBlanco(), proveedor: { id: 'p', nombre: 'P' }, concepto: 'x', monto: 100 as never, venceEn: '2026-12-01' }, hoy, false).venceEn).toMatch(/anterior a hoy/);
  });
  it('con deuda no pide proveedor ni vencimiento y avisa si el monto pasa lo disponible', () => {
    const f = pagoDeUnaDeuda(deuda, 0);
    expect(validarPago(f, hoy, true, 90_000)).toEqual({});
    expect(validarPago({ ...f, monto: 95_000 as never }, hoy, true, 90_000).monto).toMatch(/supera/);
    expect(validarPago({ ...f, monto: 0 as never }, hoy, true, 90_000).monto).toMatch(/mayor que cero/);
  });
});

describe('argumentosDeProgramar', () => {
  it('con deuda y monto sin tocar, el monto no viaja (el servidor calcula todo lo disponible)', () => {
    const f = pagoDeUnaDeuda(deuda, 0);
    expect(argumentosDeProgramar(f, 'd1', false)).toEqual({ deudaId: 'd1', concepto: 'Resmas A4', venceEn: '2026-12-20' });
  });
  it('con deuda y monto cambiado, viaja en céntimos', () => {
    const f = { ...pagoDeUnaDeuda(deuda, 0), monto: 45_050 as never, cuentaDestinoId: 'c1' };
    expect(argumentosDeProgramar(f, 'd1', true)).toEqual({ deudaId: 'd1', concepto: 'Resmas A4', venceEn: '2026-12-20', montoCentimos: 45_050, cuentaDestinoId: 'c1', confirmarDuplicado: true });
  });
  it('sin deuda crea la deuda con proveedor, concepto y monto', () => {
    const f = { ...pagoEnBlanco(), proveedor: { id: 'p9', nombre: 'Tintas SAC' }, concepto: 'Tinta negra', monto: 12_000 as never, venceEn: '2026-12-30' };
    expect(argumentosDeProgramar(f, null, false)).toEqual({ proveedorId: 'p9', concepto: 'Tinta negra', montoCentimos: 12_000, venceEn: '2026-12-30' });
  });
  it('sin deuda ni monto no arma nada', () => {
    expect(() => argumentosDeProgramar(pagoEnBlanco(), null, false)).toThrow();
  });
});

describe('aviso de duplicado', () => {
  const candidata = { id: 'x', nombre: 'PAG-2026-0001', detalle: 'pendiente, vence 2026-12-19' };
  it('lo reconoce por el conflicto con candidatas que pide confirmarDuplicado', () => {
    expect(esAvisoDeDuplicado({ codigo: 'conflicto', mensaje: 'Ya hay un pago igual. Confírmalo con «confirmarDuplicado: true».', candidatas: [candidata] })).toBe(true);
  });
  it('otros conflictos no son duplicado', () => {
    expect(esAvisoDeDuplicado({ codigo: 'conflicto', mensaje: 'Esa deuda ya tiene programado todo.' })).toBe(false);
    expect(esAvisoDeDuplicado({ codigo: 'sin_permiso', mensaje: 'confirmarDuplicado', candidatas: [candidata] })).toBe(false);
  });
  it('cada candidata se lee como «código · detalle»', () => {
    expect(lineaDeCandidata(candidata)).toBe('PAG-2026-0001 · pendiente, vence 2026-12-19');
    expect(lineaDeCandidata({ nombre: 'PAG-2' })).toBe('PAG-2');
  });
});

describe('cuentas de destino', () => {
  const cuenta = (estado: CuentaDeProveedorDto['estado'], moneda: 'PEN' | 'USD' = 'PEN') => ({ estado, moneda }) as CuentaDeProveedorDto;
  it('solo se eligen las verificadas en soles; cuenta las pendientes para avisar', () => {
    const r = cuentasParaElegir([cuenta('verificada'), cuenta('pendiente'), cuenta('inactiva'), cuenta('verificada', 'USD')]);
    expect(r.elegibles).toHaveLength(1);
    expect(r.porVerificar).toBe(1);
  });
  it('el aviso va en singular o plural, y no sale si no hay pendientes', () => {
    expect(avisoDeCuentasPorVerificar(0)).toBeNull();
    expect(avisoDeCuentasPorVerificar(1)).toMatch(/una cuenta por verificar/);
    expect(avisoDeCuentasPorVerificar(2)).toMatch(/2 cuentas por verificar/);
  });
});

describe('edición', () => {
  const original = { montoCentimos: 50_000, concepto: 'Resmas', venceEn: '2026-12-20', cuentaDestino: { id: 'c1' } } as never;
  it('sin cambios no hay nada que enviar; con cambios, solo lo cambiado', () => {
    expect(argumentosDeEdicion('p', edicionDe(original), original)).toBeNull();
    expect(argumentosDeEdicion('p', { ...edicionDe(original), monto: 40_000 as never, concepto: ' Resmas A4 ' }, original)).toEqual({ id: 'p', montoCentimos: 40_000, concepto: 'Resmas A4' });
  });
  it('quitar la cuenta de destino viaja como null', () => {
    expect(argumentosDeEdicion('p', { ...edicionDe(original), cuentaDestinoId: '' }, original)).toEqual({ id: 'p', cuentaDestinoId: null });
  });
  it('valida concepto, monto y fecha', () => {
    expect(validarEdicion({ monto: null, concepto: ' ', venceEn: '', cuentaDestinoId: '' })).toEqual({ concepto: 'Indica el concepto.', monto: 'El monto debe ser mayor que cero.', venceEn: 'Elige una fecha válida.' });
    expect(validarEdicion(edicionDe(original))).toEqual({});
  });
});
