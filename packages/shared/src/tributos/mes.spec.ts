import { describe, expect, it } from 'vitest';
import { estimarMes, type EntradaDelMes } from './mes.js';
import { comprobanteDePrueba } from './pruebas-de-tributos.js';
import { rangoDelMes, registroDeVentas } from './registros.js';
import { tributosEstimadosSchema } from '../contratos/registro-tributos.js';

const RUC = '20600000001';
const entrada = (e: Partial<EntradaDelMes> = {}): EntradaDelMes => {
  const comprobantes = e.comprobantes ?? [comprobanteDePrueba({ id: 'v1' })];
  return {
    mes: '2026-12', hoy: '2026-12-23', ventas: registroDeVentas(comprobantes, rangoDelMes('2026-12')), compras: [], comprobantes, pedidos: [], movimientos: [],
    politica: { regimen: 'rmt', tasaDeRentaMilesimas: null, personalizada: false }, fiscal: { razonSocial: 'Imprenta de prueba', ruc: RUC }, saldoAFavorCentimos: 0, lectura: 'incluidas', facturasAnuladas: null, avisos: [], ...e,
  };
};

describe('estimarMes', () => {
  it('con las ventas completas da la cifra, su sello y hasta cuándo se declara', () => {
    const r = tributosEstimadosSchema.parse(estimarMes(entrada()));
    expect(r).toMatchObject({ estado: 'estimado', enCurso: true, vencimiento: { declaracion: '2027-01-19', registros: '2027-01-18' }, sinVencimiento: null });
    expect(r.cifra).toMatchObject({ igvPorPagarCentimos: 1_800, pagoACuentaCentimos: 100, totalAPagarCentimos: 1_900 });
    expect(r.sello).toContain('Estimado');
    expect(r.avisos.join(' ')).toContain('Por confirmar con tu contador');
  });

  it('sin ventas anotadas no da ninguna cifra: dice qué falta', () => {
    const r = estimarMes(entrada({ comprobantes: [], ventas: [] }));
    expect(r).toMatchObject({ estado: 'incompleto', cifra: null });
    expect(r.completitud.falta).toHaveLength(1);
  });

  it('en el Nuevo RUS no calcula', () => {
    const r = estimarMes(entrada({ politica: { regimen: 'nrus', tasaDeRentaMilesimas: null, personalizada: true } }));
    expect(r).toMatchObject({ estado: 'no_calcula', cifra: null });
    expect(r.avisos.join(' ')).toContain('cuota fija');
  });

  it('sin el cronograma del año lo dice, y la UIT que falta también', () => {
    const comprobantes = [comprobanteDePrueba({ fechaEmision: '2027-01-10', periodo: '2027-01' })];
    const r = estimarMes(entrada({ mes: '2027-01', hoy: '2027-02-01', comprobantes, ventas: registroDeVentas(comprobantes, rangoDelMes('2027-01')) }));
    expect(r).toMatchObject({ estado: 'estimado', enCurso: false, vencimiento: null });
    expect(r.sinVencimiento).toContain('2027');
    expect(r.avisos.join(' ')).toContain('La UIT de 2027 no está cargada');
  });
});
