import { describe, expect, it } from 'vitest';
import type { CajaDelDiaDto, DeudaDto, FacturaDto, MovimientoDto, PedidoDeListaDto } from '@capaz/shared';
import { detalleDeMovimiento } from './detalle.ts';
import { SIN_EXTRAS, saldosDelMes, ventasDelMes } from './extras.ts';
import { hojasDelMes, nombreDelMes } from './hojas.ts';

const mov = (c: object) => ({ creadoEn: '2026-11-05T10:00:00Z', fecha: '2026-11-05', codigo: 'MOV-1', tipo: 'ingreso', montoCentimos: 1000, transferenciaId: null, categoriaNombre: null, cuentaNombre: 'Caja', medioDePago: 'efectivo', descripcion: null, contactoNombre: null, deudaId: null, deudaCodigo: null, deudaConcepto: null, lineas: [], ...c }) as unknown as MovimientoDto;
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
    expect(h.map((x) => x.nombre)).toEqual(['Resumen', 'Movimientos', 'Día por día', 'Por cliente', 'Por proveedor', 'Por cuenta', 'Por cobrar', 'Por pagar', 'Transferencias']);
    expect(hoja(h, 'Movimientos').filas.map((f) => (f as unknown[]).slice(-2))).toEqual([[1000, null], [null, 300]]);
    expect(hoja(h, 'Resumen').filas).toContainEqual(['Quedó', null, 700, null]);
  });

  it('lo que se debe va en dos hojas, primero lo que vence antes', () => {
    const h = hojasDelMes(datos({ deudas: [deuda({}), deuda({ codigo: 'CXC-2', venceEn: '2026-11-03', vencida: true }), deuda({ tipo: 'por_pagar', codigo: 'CXP-1' })] }));
    expect(hoja(h, 'Por cobrar').filas.map((f) => (f as unknown[])[1])).toEqual(['CXC-2', 'CXC-1']);
    expect(hoja(h, 'Por pagar').filas).toHaveLength(1);
    expect(h.map((x) => x.nombre)).not.toContain('Transferencias');
  });

  it('el resumen dice cuántos, cuánto y qué parte es cada cosa', () => {
    const movimientos = [mov({ categoriaNombre: 'Cobros', montoCentimos: 750 }), mov({ categoriaNombre: 'Troquel', montoCentimos: 250 })];
    const deudas = [deuda({ vencida: true, venceEn: '2026-11-01' })];
    const filas = hoja(hojasDelMes(datos({ movimientos, deudas }), new Date('2026-12-05T15:00:00Z')), 'Resumen').filas;
    expect(filas).toContainEqual(['Cobros', 1, 750, 750]);
    expect(filas).toContainEqual(['Vencido hace 31 a 90 días', 1, 4000, 1000]);
  });

  it('después de los diez primeros junta a los demás sin perder plata', () => {
    const movimientos = Array.from({ length: 12 }, (_, i) => mov({ contactoId: `c${i}`, contactoNombre: `Cliente ${i}` }));
    expect(hoja(hojasDelMes(datos({ movimientos })), 'Resumen').filas).toContainEqual(['Los demás (2)', 2, 2000, 167]);
  });

  it('por cliente junta por id, no por nombre, y suma lo que todavía debe', () => {
    const h = hojasDelMes(datos({ movimientos: [mov({ contactoId: 'a', contactoNombre: 'Ana' }), mov({ contactoId: 'b', contactoNombre: 'Ana' })], deudas: [deuda({ contactoId: 'a' })] }));
    expect(hoja(h, 'Por cliente').filas).toEqual([['Ana', '', 1, 1000, '2026-11-05', 1, 4000, 0], ['Ana', '', 1, 1000, '2026-11-05', 0, 0, 0]]);
  });

  it('día por día acumula, y por cuenta la transferencia no cuenta como ingreso', () => {
    const h = hojasDelMes(datos({ movimientos: [mov({ cuentaId: 'k' }), mov({ cuentaId: 'k', fecha: '2026-11-06', tipo: 'egreso', montoCentimos: 300 }), mov({ cuentaId: 'k', transferenciaId: 't', montoCentimos: 50 })] }));
    expect(hoja(h, 'Día por día').filas).toEqual([['2026-11-05', 1, 1000, 0, 1000, 1000], ['2026-11-06', 1, 0, 300, -300, 700]]);
    expect(hoja(h, 'Por cuenta').filas).toEqual([['Caja', 3, 1000, 300, 50, 0, 750]]);
  });

  it('avisa dentro del archivo si no está completo', () => {
    expect(hoja(hojasDelMes(datos({ completo: false })), 'Movimientos').notas.join(' ')).toContain('no está completo');
  });
});

const RANGO = { desde: '2026-11-01', hasta: '2026-11-30' };
const caja = (cuentas: object[]) => ({ cuentas }) as unknown as CajaDelDiaDto;
const pedido = (c: object) => ({ codigo: 'PED-1', estado: 'confirmado', fecha: '2026-11-10', clienteId: 'a', clienteNombre: 'Ana', trabajo: null, lineas: 1, subtotalCentimos: 1000, igvCentimos: 180, totalCentimos: 1180, ...c }) as unknown as PedidoDeListaDto;
const factura = (c: object) => ({ fecha: '2026-11-08', comprobante: 'F001-1', proveedorId: 'p', proveedorNombre: 'Papelera', ordenCodigo: null, venceEl: null, moneda: 'PEN', subtotalCentimos: 500, igvCentimos: 90, totalCentimos: 590, anuladoEn: null, ...c }) as unknown as FacturaDto;

describe('lo que pide el contador', () => {
  const movimientos = [mov({ cuentaId: 'k', contactoId: 'a', contactoNombre: 'Ana', montoCentimos: 1000 }), mov({ cuentaId: 'k', codigo: 'MOV-2', fecha: '2026-11-06', tipo: 'egreso', montoCentimos: 300 })];
  const saldos = saldosDelMes(caja([{ cuentaId: 'k', nombre: 'Caja', saldoInicialCentimos: 500 }]), caja([{ cuentaId: 'k', nombre: 'Caja', saldoFinalCentimos: 1200 }]), movimientos);
  const extras = { ...SIN_EXTRAS, fiscal: { razonSocial: 'Imprenta SAC', ruc: '20123456789' }, documentos: new Map([['a', 'DNI 44556677']]), saldos, pedidos: [pedido({})], facturas: [factura({}), factura({ moneda: 'USD' })] };
  const h = hojasDelMes(datos({ movimientos, extras }));

  it('lleva la razón social, el RUC de la empresa y el documento de cada quien', () => {
    expect(hoja(h, 'Resumen').notas[0]).toBe('Imprenta SAC · RUC 20123456789');
    expect((hoja(h, 'Movimientos').filas[0] as unknown[])[3]).toBe('DNI 44556677');
  });

  it('la caja empieza con el saldo, corre fila por fila y termina en el saldo del sistema', () => {
    expect(hoja(h, 'Caja y bancos').filas.slice(1).map((f) => (f as unknown[]).at(-1))).toEqual([500, 1500, 1200, 1200]);
    expect(hoja(h, 'Por cuenta').filas).toEqual([['Caja', 500, 2, 1000, 300, 0, 0, 1200]]);
  });

  it('si las filas no llegan al saldo del sistema, lo dice', () => {
    const otro = hojasDelMes(datos({ movimientos, extras: { ...extras, saldos: [{ ...saldos[0]!, finalCentimos: 1250 }] } }));
    expect(hoja(otro, 'Caja y bancos').filas).toContainEqual([null, null, null, null, 'Diferencia que no está en estas filas', null, null, 50]);
  });

  it('con la lista cortada no arma un saldo corrido', () => {
    expect(hojasDelMes(datos({ movimientos, extras, completo: false })).map((x) => x.nombre)).not.toContain('Caja y bancos');
  });

  it('separa el IGV y no suma como soles una factura en otra moneda', () => {
    expect((hoja(h, 'Ventas').filas[0] as unknown[]).slice(-3)).toEqual([1000, 180, 1180]);
    expect(hoja(h, 'Facturas de compra').filas.map((f) => (f as unknown[]).slice(-4))).toEqual([[500, 90, 590, ''], [null, null, null, 'USD 5.90 (IGV 0.90)']]);
    expect(hoja(h, 'Resumen').filas).toContainEqual(['Total facturado', 1, 590, null]);
  });

  it('las ventas son los pedidos confirmados del mes', () => {
    const lista = [pedido({}), pedido({ estado: 'borrador' }), pedido({ estado: 'cancelado' }), pedido({ fecha: '2026-10-31' })];
    expect(ventasDelMes(lista, RANGO)).toHaveLength(1);
  });

  it('dice qué conviene completar y qué quedó fuera', () => {
    const sin = hojasDelMes(datos({ movimientos, extras: { ...extras, documentos: new Map(), avisos: ['Sin las ventas: no tienes acceso a ese módulo.'] } }));
    expect(hoja(sin, 'Resumen').filas).toContainEqual(['Ingresos de clientes sin RUC ni DNI', 1, 1000, 1000]);
    expect(hoja(sin, 'Resumen').notas.join(' ')).toContain('Sin las ventas');
  });
});
