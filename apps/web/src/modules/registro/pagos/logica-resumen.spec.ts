import { describe, expect, it } from 'vitest';
import type { ResumenDePagosDto } from '@capaz/shared';
import { barrasDeCategoria, monedasParaMostrar, tarjetasDeResumen, textoDelRangoDeGasto } from './logica-resumen.ts';

const c = (cantidad: number, montoCentimos: number) => ({ cantidad, montoCentimos });
const pen = { moneda: 'PEN' as const, pendientePorAprobar: c(3, 123_450), aprobadoSinPagar: c(1, 50_000), enLote: c(0, 0), pagadoHoy: c(1, 20_000), pagadoEstaSemana: c(4, 90_000), vencidos: c(2, 70_000) };
const usd = { ...pen, moneda: 'USD' as const, pendientePorAprobar: c(0, 0), aprobadoSinPagar: c(0, 0), pagadoHoy: c(0, 0), pagadoEstaSemana: c(0, 0), vencidos: c(0, 0) };

describe('tarjetasDeResumen', () => {
  it('muestra seis cifras en soles con su cantidad de pagos', () => {
    const t = tarjetasDeResumen(pen);
    expect(t.map((x) => x.etiqueta)).toEqual(['Por aprobar', 'Aprobado sin pagar', 'En lote', 'Pagado hoy', 'Pagado esta semana', 'Vencidos']);
    expect(t[0]).toMatchObject({ valor: 'S/ 1,234.50', ayuda: '3 pagos', tono: 'aviso' });
    expect(t[1]!.ayuda).toBe('1 pago');
  });
  it('los vencidos van en rojo solo si hay, y lo pagado en verde', () => {
    expect(tarjetasDeResumen(pen).find((x) => x.id === 'vencidos')!.tono).toBe('peligro');
    expect(tarjetasDeResumen({ ...pen, vencidos: c(0, 0) }).find((x) => x.id === 'vencidos')!.tono).toBe('neutro');
    expect(tarjetasDeResumen(pen).find((x) => x.id === 'hoy')!.tono).toBe('exito');
  });
});

describe('monedasParaMostrar', () => {
  it('soles siempre; dólares solo si tienen algo', () => {
    expect(monedasParaMostrar([pen, usd]).map((m) => m.moneda)).toEqual(['PEN']);
    expect(monedasParaMostrar([{ ...usd, enLote: c(1, 100) }, pen]).map((m) => m.moneda)).toEqual(['USD', 'PEN']);
  });
});

describe('barrasDeCategoria', () => {
  const items: ResumenDePagosDto['gastoPorCategoria'] = [
    { categoriaId: 'a', categoria: 'Papel', moneda: 'PEN', cantidad: 2, montoCentimos: 20_000 },
    { categoriaId: null, categoria: 'Sin categoría', moneda: 'PEN', cantidad: 1, montoCentimos: 5_000 },
    { categoriaId: 'b', categoria: 'Tintas', moneda: 'PEN', cantidad: 4, montoCentimos: 40_000 },
    { categoriaId: 'c', categoria: 'Dólares', moneda: 'USD', cantidad: 1, montoCentimos: 99_999 },
  ];
  it('ordena de mayor a menor y mide cada barra contra la mayor', () => {
    const b = barrasDeCategoria(items);
    expect(b.map((x) => [x.categoria, x.porcentaje, x.texto])).toEqual([['Tintas', 100, 'S/ 400.00'], ['Papel', 50, 'S/ 200.00'], ['Sin categoría', 13, 'S/ 50.00']]);
    expect(b[0]!.ayuda).toBe('4 pagos');
  });
  it('sin gasto no hay barras', () => {
    expect(barrasDeCategoria([])).toEqual([]);
  });
  it('dice el rango en formato de día', () => {
    expect(textoDelRangoDeGasto('2026-12-01', '2026-12-15')).toBe('Del 01/12/2026 al 15/12/2026');
  });
});
