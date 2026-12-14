import { describe, expect, it } from 'vitest';
import type { ConstanciaDto } from '@capaz/shared';
import { cambiosDelTotal, declaracionDeConstancia, filasDePagos, totalesDeConstancia } from './constancia.ts';

const base: ConstanciaDto = {
  id: '1', codigo: 'CC-2026-0001', deudaId: 'd', deudaCodigo: 'CXC-2026-0007', clienteNombre: 'Imprenta Sol', clienteDocumento: 'RUC 20601234567', concepto: 'Volantes',
  totalOriginalCentimos: 120_000, totalCentimos: 120_000, aFavorCentimos: 0,
  pagos: [{ codigo: 'MOV-2026-000101', fecha: '2026-12-01', medio: 'yape', montoCentimos: 50_000 }, { codigo: 'MOV-2026-000117', fecha: '2026-12-10', medio: 'efectivo', montoCentimos: 70_000 }],
  ajustes: [], estado: 'vigente', emitidaEn: '2026-12-10T15:00:00.000Z', emitidaPorNombre: 'Ana', anuladaEn: null, motivoAnulacion: null,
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
