import { describe, expect, it } from 'vitest';
import { confianzaDeProyeccion, conReparos, mesesAntes, proyectarCierre, type EntradaDeProyeccion, type MesDeReferencia } from './proyeccion.js';

const mesDe = (mes: string, vendidoCentimos: number, igvDeComprasCentimos: number | null = null): MesDeReferencia => ({ mes, vendidoCentimos, igvDeComprasCentimos });
const proyectar = (e: Partial<EntradaDeProyeccion> = {}) => {
  const r = proyectarCierre({ mes: '2026-12', hoy: '2026-12-10', vendidoCentimos: 100_000, igvDeLoVendidoCentimos: 18_000, anteriores: [], ...e });
  return r.ok ? r.proyeccion : r.motivo;
};

describe('proyectarCierre', () => {
  it('sin meses anteriores sigue el ritmo de los días que van', () => {
    // 10 días a S/ 100 diarios; faltan 21.
    expect(proyectar()).toMatchObject({ diasDelMes: 31, transcurridos: 10, faltan: 21, porVenderCentimos: 210_000, igvPorVenderCentimos: 37_800, igvPorComprarCentimos: 0, mesesDeVentas: [], ventaDiariaAnteriorCentimos: null });
  });

  it('con un mes anterior mezcla los dos ritmos, y si son iguales da lo mismo', () => {
    expect(proyectar({ anteriores: [mesDe('2026-11', 300_000)] })).toMatchObject({ porVenderCentimos: 210_000, ventaDiariaAnteriorCentimos: 10_000 });
    // Ritmo = 10/31 × 10,000 + 21/31 × 20,000 = 16,774.19 por día, por 21 días.
    expect(proyectar({ anteriores: [mesDe('2026-11', 600_000)] })).toMatchObject({ porVenderCentimos: 352_258, mesesDeVentas: ['2026-11'] });
  });

  it('mira hasta tres meses, salta los que no tienen ventas y no mira más atrás', () => {
    const anteriores = [mesDe('2026-11', 300_000), mesDe('2026-10', 0), mesDe('2026-09', 300_000), mesDe('2026-08', 90_000_000)];
    expect(proyectar({ anteriores })).toMatchObject({ porVenderCentimos: 210_000, mesesDeVentas: ['2026-09', '2026-11'] });
  });

  it('el primer día se apoya en los meses anteriores; sin ellos no da cifra', () => {
    const primero = { hoy: '2026-12-01', vendidoCentimos: 10_000 };
    expect(proyectar({ ...primero, anteriores: [mesDe('2026-11', 300_000)] })).toMatchObject({ transcurridos: 1, porVenderCentimos: 300_000 });
    expect(proyectar(primero)).toContain('Es muy pronto: van 1 día');
    expect(proyectar({ hoy: '2026-12-03' })).toMatchObject({ transcurridos: 3 });
  });

  it('el último día no agrega nada', () => {
    expect(proyectar({ hoy: '2026-12-31', anteriores: [mesDe('2026-11', 900_000, 50_000)] })).toMatchObject({ faltan: 0, porVenderCentimos: 0, igvPorVenderCentimos: 0, igvPorComprarCentimos: 0 });
  });

  it('un mes cerrado, uno futuro o uno sin ventas no se proyectan: dice por qué', () => {
    expect(proyectar({ mes: '2026-11' })).toContain('ya cerró');
    expect(proyectar({ mes: '2027-01' })).toContain('todavía no empieza');
    expect(proyectar({ vendidoCentimos: 0 })).toContain('no hay de dónde proyectar');
    // Con notas de crédito por más de lo vendido tampoco.
    expect(proyectar({ vendidoCentimos: -5_000 })).toContain('no hay de dónde proyectar');
  });

  it('las compras suman el promedio diario anterior y nunca repiten una compra grande de este mes', () => {
    expect(proyectar({ anteriores: [mesDe('2026-11', 300_000, 30_000), mesDe('2026-10', 310_000, null)] })).toMatchObject({ igvPorComprarCentimos: 21_000, mesesDeCompras: ['2026-11'] });
  });

  it('siempre da céntimos enteros', () => {
    const p = proyectar({ hoy: '2026-12-07', vendidoCentimos: 33_333, igvDeLoVendidoCentimos: 6_001, anteriores: [mesDe('2026-11', 77_777, 1_111)] });
    if (typeof p === 'string') throw new Error(p);
    for (const n of [p.porVenderCentimos, p.igvPorVenderCentimos, p.igvPorComprarCentimos, p.ventaDiariaAnteriorCentimos]) expect(Number.isSafeInteger(n)).toBe(true);
  });
});

describe('la confianza', () => {
  const nivel = (transcurridos: number, n: number) => confianzaDeProyeccion({ diasDelMes: 30, transcurridos, mesesDeVentas: ['a', 'b', 'c'].slice(0, n) });

  it('sube con los días y con los meses para comparar, y baja un escalón si hay reparos', () => {
    expect([nivel(2, 0), nivel(6, 3), nivel(7, 1), nivel(15, 0), nivel(15, 1), nivel(15, 2)]).toEqual(['baja', 'baja', 'media', 'media', 'media', 'alta']);
    expect([conReparos('alta', 0), conReparos('alta', 2), conReparos('baja', 1)]).toEqual(['alta', 'media', 'baja']);
  });
});

it('mesesAntes cruza el año', () => {
  expect([mesesAntes('2026-12', 11), mesesAntes('2027-01', 1), mesesAntes('2026-05', 0)]).toEqual(['2026-01', '2026-12', '2026-05']);
});
