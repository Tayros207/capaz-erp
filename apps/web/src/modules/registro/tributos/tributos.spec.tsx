import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { estimarMes, rangoDelMes, registroDeCompras, registroDeVentas, SELLO_DE_ESTIMADO, type ComprobanteDto, type TributosAcumuladosDto, type TributosEstimadosDto } from '@capaz/shared';
import { armarDeclaracion } from '../contador/declaracion/hojas-de-declaracion.ts';
import { FichaDelAnio } from './ficha-del-anio.tsx';
import { FichaDelMes } from './ficha-del-mes.tsx';
import { textoDelVencimiento, tonoDelTope } from './logica-de-tributos.ts';

const FISCAL = { razonSocial: 'Imprenta de prueba', ruc: '20600000001' };
const comprobante = (c: Partial<ComprobanteDto>): ComprobanteDto => ({
  id: 'v1', sentido: 'venta', tipo: '01', serie: 'F001', numero: '1', fechaEmision: '2026-12-10', fechaVencimiento: null, contactoId: 'k1', contactoNombre: 'Cliente', contactoDocumentoTipo: 'ruc', contactoDocumentoNumero: '20100070970',
  baseCentimos: 1_000_033, igvCentimos: 180_006, noGravadoCentimos: 0, totalCentimos: 1_180_039, moneda: 'PEN', tipoCambioMilesimas: null, modificaTipo: null, modificaSerie: null, modificaNumero: null, origenTipo: null, origenId: null,
  conRucDelComprador: null, contactoEsNuevoRus: false, primeroId: c.id ?? 'v1', notas: null, estado: 'vigente', motivoAnulacion: null, anulacion: null, creadoEn: '2026-12-10T10:00:00.000Z', periodo: (c.fechaEmision ?? '2026-12-10').slice(0, 7), ...c,
});

const TRES_MESES: ComprobanteDto[] = [
  comprobante({ id: 'a', fechaEmision: '2026-10-05', baseCentimos: 70_000_017, igvCentimos: 12_600_003, totalCentimos: 82_600_020 }),
  comprobante({ id: 'b', numero: '2', fechaEmision: '2026-11-07', baseCentimos: 99_999_999, igvCentimos: 18_000_000, totalCentimos: 117_999_999 }),
  comprobante({ id: 'c', numero: '3', fechaEmision: '2026-12-10' }),
  comprobante({ id: 'n', tipo: '07', serie: 'FC01', fechaEmision: '2026-11-20', baseCentimos: 33_333, igvCentimos: 6_000, totalCentimos: 39_333 }),
  comprobante({ id: 'd', sentido: 'compra', serie: 'E001', numero: '77', fechaEmision: '2026-10-08', baseCentimos: 5_555_555, igvCentimos: 1_000_000, totalCentimos: 6_555_555 }),
  comprobante({ id: 'e', sentido: 'compra', tipo: '03', serie: 'B001', numero: '9', fechaEmision: '2026-12-09', baseCentimos: 10_000, igvCentimos: 1_800, totalCentimos: 11_800 }),
];

function delServidor(mes: string, comprobantes = TRES_MESES): TributosEstimadosDto {
  const rango = rangoDelMes(mes);
  return estimarMes({
    mes, hoy: '2026-12-23', ventas: registroDeVentas(comprobantes, rango), compras: registroDeCompras(comprobantes, [], new Map(), rango), comprobantes, pedidos: [], movimientos: [],
    politica: { regimen: 'rmt', tasaDeRentaMilesimas: null, personalizada: false }, fiscal: FISCAL, saldoAFavorCentimos: 12_345, lectura: 'sin_modulo', facturasAnuladas: null, avisos: [],
  });
}
const pintar = (t: TributosEstimadosDto) => renderToStaticMarkup(<MemoryRouter><FichaDelMes t={t} hoy="2026-12-23" /></MemoryRouter>);

describe('la estimación y la «Declaración del mes»', () => {
  it('dan la misma cifra al céntimo en tres meses, también al pasar las 300 UIT', () => {
    const tasas = ['2026-10', '2026-11', '2026-12'].map((mes) => {
      const d = armarDeclaracion({ mes, rango: rangoDelMes(mes), comprobantes: TRES_MESES, facturas: null, pedidos: [], movimientos: [], documentos: null, fiscal: FISCAL, opciones: { regimen: 'rmt', saldoAFavorCentimos: 12_345 } });
      const t = delServidor(mes);
      expect(t.estado, mes).toBe('estimado');
      expect(d.liquidacion, mes).toMatchObject(t.cifra!);
      expect(d.completitud, mes).toEqual(t.completitud);
      return t.cifra!.tasaDeRentaMilesimas;
    });
    expect(tasas).toEqual([1000, 1500, 1500]);
  });
});

describe('FichaDelMes', () => {
  it('con cifra muestra el total, el sello y hasta cuándo se declara', () => {
    const h = pintar(delServidor('2026-12'));
    for (const t of ['Total estimado', 'Estimado', SELLO_DE_ESTIMADO, 'En curso', 'vence en 27 días', '19 de enero de 2027', '18 de enero de 2027', 'Ventas completas', '¿Cómo salió este cálculo?', 'por confirmar']) expect(h, t).toContain(t);
  });

  it('sin ventas anotadas no muestra ninguna cifra: dice qué falta y lleva a anotarlas', () => {
    const h = pintar(delServidor('2026-12', TRES_MESES.filter((c) => c.sentido === 'compra')));
    for (const t of ['Todavía no se puede estimar', 'No hay ninguna venta anotada', '/comprobantes?ver=ventas&amp;mes=2026-12', 'Faltan ventas']) expect(h, t).toContain(t);
    for (const t of ['Total estimado', '¿Cómo salió']) expect(h, t).not.toContain(t);
  });

  it('sin el cronograma del año lo dice en vez de callar la fecha', () => {
    expect(textoDelVencimiento(delServidor('2027-01'), '2027-02-01')).toMatchObject({ titulo: 'No sabemos hasta cuándo se declara', detalle: expect.stringContaining('2027') });
  });
});

describe('FichaDelAnio', () => {
  const a: TributosAcumuladosDto = {
    anio: 2026, estimado: true, sello: SELLO_DE_ESTIMADO, regimen: 'rmt', regimenConfirmado: false, ingresosCentimos: 140_250_000, comprasCentimos: 0, esMinimo: true, mesesSinVentas: ['2026-10', '2026-11'],
    topeDeIngresos: { topeCentimos: 935_000_000, usadoPorcentaje: 15, quedaCentimos: 794_750_000 }, topeDeCompras: null, tope300Uit: { topeCentimos: 165_000_000, usadoPorcentaje: 85, quedaCentimos: 24_750_000 }, meses: [], avisos: ['Hay meses sin ventas anotadas.'],
  };

  it('dice cuánto se lleva de cada tope y que es un mínimo si faltan meses', () => {
    const h = renderToStaticMarkup(<FichaDelAnio a={a} boletas={null} />);
    for (const t of ['Al menos 85 %', 'Al menos 15 %', 'octubre, noviembre', 'Hay meses sin ventas anotadas.']) expect(h, t).toContain(t);
    expect(h).not.toContain('Compras del año');
    expect([79, 80, 100].map(tonoDelTope)).toEqual(['neutro', 'aviso', 'peligro']);
  });
});
