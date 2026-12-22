import type { PagoAlPersonalDto } from '@capaz/shared';
import { describe, expect, it } from 'vitest';
import { resumirPagos } from './resumen-de-pagos.js';

const pago = (extra: Partial<PagoAlPersonalDto>): PagoAlPersonalDto => ({
  id: 'p', codigo: 'PP-2026-0001', colaboradorId: 'c1', colaboradorNombre: 'Rosa', colaboradorDocumento: 'DNI 1', periodoDesde: '2026-12-14', periodoHasta: '2026-12-20',
  baseCentimos: 35_000, extrasCentimos: 0, descuentosCentimos: 0, aPagarCentimos: 35_000, estado: 'pagado', pagadoEl: '2026-12-19', medioDePago: 'efectivo', numeroDeOperacion: null,
  pagadoPor: 'u1', pagadoEn: '2026-12-19T15:00:00.000Z', nota: null, tipo: 'periodo', tieneComprobante: false, reemplazaA: null, anuladoEn: null, anuladoPor: null, motivoAnulacion: null,
  creadoPor: 'u1', creadoEn: '2026-12-19T15:00:00.000Z', conceptos: [],
  ...extra,
});
const nada = { cantidad: 0, totalCentimos: 0 };

describe('resumirPagos', () => {
  it('suma lo pagado, por persona (en orden alfabético) y por medio (de mayor a menor)', () => {
    const r = resumirPagos({
      desde: '2026-12-01', hasta: '2026-12-31', completo: true, adelantos: nada, devoluciones: nada,
      pagos: [
        pago({ id: 'p1' }),
        pago({ id: 'p2', extrasCentimos: 5_000, descuentosCentimos: 10_000, aPagarCentimos: 30_000, medioDePago: 'yape' }),
        pago({ id: 'p3', colaboradorId: 'c2', colaboradorNombre: 'Ana', baseCentimos: 80_000, aPagarCentimos: 80_000, medioDePago: 'yape' }),
      ],
    });
    expect(r.pagos).toEqual({ cantidad: 3, baseCentimos: 150_000, extrasCentimos: 5_000, descuentosCentimos: 10_000, entregadoCentimos: 145_000 });
    expect(r.porPersona.map((p) => [p.nombre, p.pagos, p.entregadoCentimos])).toEqual([['Ana', 1, 80_000], ['Rosa', 2, 65_000]]);
    expect(r.porMedio).toEqual([{ medio: 'yape', centimos: 110_000 }, { medio: 'efectivo', centimos: 35_000 }]);
    expect(r.filas.map((f) => f.id)).toEqual(['p1', 'p2', 'p3']);
  });
  it('lo que salió: lo entregado más los adelantos dados, menos lo devuelto', () => {
    const r = resumirPagos({ desde: '2026-12-01', hasta: '2026-12-31', completo: false, pagos: [pago({ descuentosCentimos: 10_000, aPagarCentimos: 25_000 })], adelantos: { cantidad: 2, totalCentimos: 20_000 }, devoluciones: { cantidad: 1, totalCentimos: 3_000 } });
    expect(r.salioCentimos).toBe(42_000);
    expect(r.completo).toBe(false);
  });
  it('sin pagos, todo en cero', () => {
    expect(resumirPagos({ desde: '2026-12-01', hasta: '2026-12-31', completo: true, pagos: [], adelantos: nada, devoluciones: nada })).toMatchObject({ salioCentimos: 0, porPersona: [], porMedio: [], pagos: { cantidad: 0, entregadoCentimos: 0 } });
  });
});
