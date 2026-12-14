import { describe, expect, it } from 'vitest';
import type { ConstanciaDto } from '@capaz/shared';
import { cambiosDelTotal, declaracionDeConstancia, filasDePagos, filasDelTrabajo, muestraPrecios, totalesDeConstancia, totalesDelTrabajo } from './constancia.ts';

const base: ConstanciaDto = {
  id: '1', codigo: 'CC-2026-0001', deudaId: 'd', deudaCodigo: 'CXC-2026-0007', clienteNombre: 'Imprenta Sol', clienteDocumento: 'RUC 20601234567', concepto: 'Volantes',
  totalOriginalCentimos: 120_000, totalCentimos: 120_000, aFavorCentimos: 0,
  pagos: [{ codigo: 'MOV-2026-000101', fecha: '2026-12-01', medio: 'yape', montoCentimos: 50_000 }, { codigo: 'MOV-2026-000117', fecha: '2026-12-10', medio: 'efectivo', montoCentimos: 70_000 }],
  ajustes: [], trabajo: null, estado: 'vigente', emitidaEn: '2026-12-10T15:00:00.000Z', emitidaPorNombre: 'Ana', anuladaEn: null, motivoAnulacion: null,
};
const totales = (c: Partial<ConstanciaDto>) => totalesDeConstancia({ ...base, ...c }).map((f) => `${f.etiqueta} ${f.valor}`);

describe('constancia de cancelación', () => {
  it('dice que está cancelado y lista cada pago', () => {
    expect(declaracionDeConstancia(base)).toContain('Imprenta Sol (RUC 20601234567) ha cancelado en su totalidad «Volantes», por un total de S/ 1,200.00');
    expect(filasDePagos(base).map((f) => [f.fecha, f.medio, f.monto])).toEqual([['01/12/2026', 'Yape', 50_000], ['10/12/2026', 'Efectivo', 70_000]]);
    expect(totales({})).toEqual(['Total del trabajo S/ 1,200.00', 'Total pagado S/ 1,200.00', 'Saldo pendiente S/ 0.00']);
  });

  it('una rebaja se ve, y lo pagado de más queda a favor', () => {
    expect(totales({ totalCentimos: 100_000 })).toEqual(['Total original S/ 1,200.00', 'Rebaja S/ 200.00', 'Total del trabajo S/ 1,000.00', 'Total pagado S/ 1,200.00', 'Saldo pendiente S/ 0.00']);
    expect(totales({ aFavorCentimos: 20_000 })).toEqual(['Total original S/ 1,200.00', 'Rebaja S/ 200.00', 'Total del trabajo S/ 1,000.00', 'Total pagado S/ 1,200.00', 'Saldo pendiente S/ 0.00', 'A favor del cliente S/ 200.00']);
    expect(cambiosDelTotal({ ...base, ajustes: [{ fecha: '2026-12-05T12:00:00.000Z', montoCentimos: 0, motivo: 'Precio acordado' }] })).toEqual(['05/12/2026: Precio acordado']);
  });

  it('anulada no acredita nada y dice por qué', () => {
    const texto = declaracionDeConstancia({ ...base, estado: 'anulada', anuladaEn: '2026-12-12T12:00:00.000Z', motivoAnulacion: 'Se anuló un pago de la deuda' });
    expect(texto).toBe('Esta constancia fue anulada el 12/12/2026. Se anuló un pago de la deuda. No acredita ningún pago.');
    expect(totales({ estado: 'anulada', aFavorCentimos: 20_000 }).join(' ')).not.toMatch(/Saldo pendiente|A favor/);
  });
});

describe('el detalle del trabajo', () => {
  const linea = { descripcion: 'Tarjetas', unidad: 'millar', cantidadMilesimas: 2_000, precioUnitarioMilesimas: 600_000, importeCentimos: 120_000, material: 'couché 350 g', medida: null, colores: null, acabado: 'hot stamping' };
  const trabajo = { lineas: [linea], subtotalCentimos: 101_695, igvCentimos: 18_305, igvPorcentaje: 18, totalCentimos: 120_000 };
  const con = (extra: Partial<ConstanciaDto> = {}): ConstanciaDto => ({ ...base, trabajo, ...extra });

  it('cada línea lleva su ficha con etiquetas, y con IGV se desglosa', () => {
    expect(filasDelTrabajo(con())).toMatchObject([{ n: 1, descripcion: 'Tarjetas', ficha: 'Material: couché 350 g · Acabado: hot stamping', importe: 'S/ 1,200.00' }]);
    expect(totalesDelTrabajo(con()).map((f) => `${f.etiqueta} ${f.valor}`)).toEqual(['Subtotal S/ 1,016.95', 'IGV (18%) S/ 183.05', 'Total S/ 1,200.00']);
    expect(totalesDelTrabajo(con({ trabajo: { ...trabajo, subtotalCentimos: 120_000, igvCentimos: 0 } }))).toEqual([]);
  });

  it('con una rebaja acordada los precios siguen cuadrando con el total original', () => {
    expect(muestraPrecios(con({ totalCentimos: 100_000 }))).toBe(true);
  });

  it('si el pedido dice otro total que la cuenta, se describe el trabajo sin precios', () => {
    const otro = con({ totalOriginalCentimos: 60_000, totalCentimos: 60_000 });
    expect(muestraPrecios(otro)).toBe(false);
    expect(totalesDelTrabajo(otro)).toEqual([]);
    expect(filasDelTrabajo(otro)).toHaveLength(1);
  });

  it('sin trabajo no hay filas', () => {
    expect(filasDelTrabajo(base)).toEqual([]);
    expect(muestraPrecios(base)).toBe(false);
  });
});
