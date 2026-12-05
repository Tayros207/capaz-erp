import { describe, expect, it } from 'vitest';
import type { DeudaDto, MovimientoDto } from '@capaz/shared';
import { detalleDeMovimiento, hojasDelMes, nombreDelMes } from './hojas.ts';

const mov = (c: object) => ({ fecha: '2026-11-05', codigo: 'MOV-1', tipo: 'ingreso', montoCentimos: 1000, transferenciaId: null, categoriaNombre: null, cuentaNombre: 'Caja', medioDePago: 'efectivo', descripcion: null, contactoNombre: null, deudaId: null, deudaCodigo: null, deudaConcepto: null, lineas: [], ...c }) as unknown as MovimientoDto;
const deuda = (c: object) => ({ tipo: 'por_cobrar', codigo: 'CXC-1', contactoNombre: 'Ana', concepto: 'Volantes', fecha: '2026-11-01', venceEn: null, vencida: false, totalCentimos: 5000, abonadoCentimos: 1000, saldoCentimos: 4000, ...c }) as unknown as DeudaDto;
const linea = (c: object) => ({ descripcion: 'Papel', unidad: 'millar', cantidadMilesimas: 2000, precioUnitarioMilesimas: 5000, subtotalCentimos: 1000, ...c });
const datos = (c: object) => ({ empresa: 'Mi Empresa', mes: '2026-11', movimientos: [], deudas: [], completo: true, ...c });
const hoja = (h: ReturnType<typeof hojasDelMes>, nombre: string) => h.find((x) => x.nombre === nombre)!;

describe('el Excel del mes', () => {
  it('nombra el mes', () => {
    expect(nombreDelMes('2026-11')).toBe('Noviembre 2026');
  });

  it('un pago dice de qué trabajo fue, sin repetir la nota automática', () => {
    const abono = { deudaId: 'd', deudaCodigo: 'CXC-1', deudaConcepto: '500 volantes · Pedido PED-1' };
    expect(detalleDeMovimiento(mov({ ...abono, descripcion: 'Abono de CXC-1' }))).toBe('500 volantes · Pedido PED-1 · CXC-1');
    expect(detalleDeMovimiento(mov({ ...abono, descripcion: 'adelanto' }))).toBe('500 volantes · Pedido PED-1 · CXC-1 · adelanto');
  });

  it('un gasto con productos trae un renglón por cada uno', () => {
    expect(detalleDeMovimiento(mov({ descripcion: 'Compra', lineas: [linea({})] })).split('\n')).toHaveLength(2);
    expect(detalleDeMovimiento(mov({ lineas: [linea({}), linea({ descripcion: 'Tinta' })] }))).toMatch(/^Papel · 2 millar × S\/ 5\.00 = .*\nTinta/);
  });

  it('separa ingresos de egresos y deja las transferencias en su hoja', () => {
    const h = hojasDelMes(datos({ movimientos: [mov({}), mov({ codigo: 'MOV-2', tipo: 'egreso', montoCentimos: 300 }), mov({ codigo: 'MOV-3', transferenciaId: 't' })] }));
    expect(h.map((x) => x.nombre)).toEqual(['Resumen', 'Movimientos', 'Por cobrar', 'Por pagar', 'Transferencias']);
    expect(hoja(h, 'Movimientos').filas.map((f) => (f as unknown[]).slice(-2))).toEqual([[1000, null], [null, 300]]);
    expect(hoja(h, 'Resumen').filas).toContainEqual(['Quedó', 700]);
  });

  it('lo que se debe va en dos hojas, primero lo que vence antes', () => {
    const h = hojasDelMes(datos({ deudas: [deuda({}), deuda({ codigo: 'CXC-2', venceEn: '2026-11-03', vencida: true }), deuda({ tipo: 'por_pagar', codigo: 'CXP-1' })] }));
    expect(hoja(h, 'Por cobrar').filas.map((f) => (f as unknown[])[1])).toEqual(['CXC-2', 'CXC-1']);
    expect(hoja(h, 'Por pagar').filas).toHaveLength(1);
    expect(h.map((x) => x.nombre)).not.toContain('Transferencias');
  });

  it('avisa dentro del archivo si no está completo', () => {
    expect(hoja(hojasDelMes(datos({ completo: false })), 'Movimientos').notas.join(' ')).toContain('no está completo');
  });
});
