import { describe, expect, it } from 'vitest';
import {
  argumentosDeListadoDePagos, diasEntre, FILTROS_DE_PAGOS_VACIOS, hayFiltros, permisosDePagos, plazoDelPago, puedeVerArchivos, seleccionDePestana, seleccionVigente,
  sePuedeAnularElPago, sePuedeAprobarElPago, sePuedeEditarElPago, sePuedeRechazarElPago, textoDeAprobaciones, textoDeContador, totalDeElegidos, SIN_PERMISOS_DE_PAGOS,
} from './logica-pagos.ts';

const TODOS = { programar: true, aprobar: true, ejecutar: true, configurar: true };

describe('permisosDePagos', () => {
  it('lee los cuatro permisos de la sesión', () => {
    expect(permisosDePagos({ permisos: ['registro:ver', 'registro:pagos_programar', 'registro:pagos_ejecutar'] })).toEqual({ programar: true, aprobar: false, ejecutar: true, configurar: false });
  });
  it('un lector (o nadie) no tiene ninguno', () => {
    expect(permisosDePagos({ permisos: ['registro:ver', 'registro:reportes'] })).toEqual(SIN_PERMISOS_DE_PAGOS);
    expect(permisosDePagos(null)).toEqual(SIN_PERMISOS_DE_PAGOS);
  });
  it('los archivos de los comprobantes: solo quien paga o aprueba', () => {
    expect(puedeVerArchivos({ ...SIN_PERMISOS_DE_PAGOS, ejecutar: true })).toBe(true);
    expect(puedeVerArchivos({ ...SIN_PERMISOS_DE_PAGOS, aprobar: true })).toBe(true);
    expect(puedeVerArchivos({ ...SIN_PERMISOS_DE_PAGOS, programar: true })).toBe(false);
  });
});

describe('textoDeContador', () => {
  it('muestra la cantidad y, si hay más páginas o se llegó al tope, «100+»', () => {
    expect(textoDeContador(3, false)).toBe('3');
    expect(textoDeContador(0, false)).toBe('0');
    expect(textoDeContador(100, false)).toBe('100+');
    expect(textoDeContador(40, true)).toBe('100+');
    expect(textoDeContador(undefined, false)).toBeNull();
  });
});

describe('textoDeAprobaciones', () => {
  it('un pendiente cuenta sus aprobaciones contra las que necesita', () => {
    expect(textoDeAprobaciones({ estado: 'pendiente', aprobadores: [], aprobacionesNecesarias: 1 })).toBe('Sin aprobar');
    expect(textoDeAprobaciones({ estado: 'pendiente', aprobadores: ['a'], aprobacionesNecesarias: 2 })).toBe('1 de 2 aprobaciones');
    expect(textoDeAprobaciones({ estado: 'pendiente', aprobadores: [], aprobacionesNecesarias: 2 })).toBe('0 de 2 aprobaciones');
  });
  it('un aprobado dice cuántas lleva; un pagado, nada', () => {
    expect(textoDeAprobaciones({ estado: 'aprobado', aprobadores: ['a', 'b'], aprobacionesNecesarias: 2 })).toBe('2 aprobaciones');
    expect(textoDeAprobaciones({ estado: 'pagado', aprobadores: ['a'], aprobacionesNecesarias: 1 })).toBeNull();
  });
});

describe('plazoDelPago', () => {
  const plazo = (vence: string, estado: Parameters<typeof plazoDelPago>[2] = 'pendiente') => plazoDelPago(vence, '2026-12-15', estado);
  it('cuenta los días entre fechas sin zona horaria (también a fin de mes y de año)', () => {
    expect(diasEntre('2026-12-15', '2026-12-20')).toBe(5);
    expect(diasEntre('2026-12-30', '2027-01-02')).toBe(3);
    expect(diasEntre('2026-12-15', '2026-12-14')).toBe(-1);
  });
  it('vencido en rojo, hoy y los próximos tres días en ámbar, el resto sin color', () => {
    expect(plazo('2026-12-10')).toEqual({ texto: 'Venció hace 5 días', tono: 'peligro' });
    expect(plazo('2026-12-14')).toEqual({ texto: 'Venció ayer', tono: 'peligro' });
    expect(plazo('2026-12-15')).toEqual({ texto: 'Vence hoy', tono: 'aviso' });
    expect(plazo('2026-12-16')).toEqual({ texto: 'Vence mañana', tono: 'aviso' });
    expect(plazo('2026-12-18')).toEqual({ texto: 'Vence en 3 días', tono: 'aviso' });
    expect(plazo('2026-12-19')).toEqual({ texto: 'Vence en 4 días', tono: 'neutro' });
  });
  it('lo pagado, rechazado o anulado ya no tiene plazo', () => {
    expect(plazo('2026-12-01', 'pagado')).toBeNull();
    expect(plazo('2026-12-01', 'anulado')).toBeNull();
    expect(plazo('2026-12-01', 'rechazado')).toBeNull();
    expect(plazo('2026-12-01', 'en_lote')?.tono).toBe('peligro');
  });
});

describe('argumentosDeListadoDePagos', () => {
  it('sin filtros, solo estado y límite', () => {
    expect(argumentosDeListadoDePagos('pendiente', FILTROS_DE_PAGOS_VACIOS, 25)).toEqual({ estado: 'pendiente', limite: 25 });
  });
  it('lleva proveedor, texto recortado, fechas y cursor cuando hay', () => {
    const f = { proveedor: { id: 'p1', nombre: 'Papelera' }, buscar: '  resma ', desde: '2026-12-01', hasta: '2026-12-31' };
    expect(argumentosDeListadoDePagos('aprobado', f, 25, 'c1')).toEqual({ estado: 'aprobado', limite: 25, proveedorId: 'p1', buscar: 'resma', desde: '2026-12-01', hasta: '2026-12-31', cursor: 'c1' });
  });
  it('un rango al revés no viaja (el servidor lo rechazaría)', () => {
    const r = argumentosDeListadoDePagos('pendiente', { ...FILTROS_DE_PAGOS_VACIOS, desde: '2026-12-31', hasta: '2026-12-01' }, 25);
    expect(r).toEqual({ estado: 'pendiente', limite: 25 });
  });
  it('sabe si hay filtros puestos', () => {
    expect(hayFiltros(FILTROS_DE_PAGOS_VACIOS)).toBe(false);
    expect(hayFiltros({ ...FILTROS_DE_PAGOS_VACIOS, buscar: ' ' })).toBe(false);
    expect(hayFiltros({ ...FILTROS_DE_PAGOS_VACIOS, desde: '2026-12-01' })).toBe(true);
  });
});

describe('qué botones ve cada permiso', () => {
  it('editar: solo pendiente o rechazado y con permiso de programar', () => {
    expect(sePuedeEditarElPago({ estado: 'pendiente' }, TODOS)).toBe(true);
    expect(sePuedeEditarElPago({ estado: 'rechazado' }, TODOS)).toBe(true);
    expect(sePuedeEditarElPago({ estado: 'aprobado' }, TODOS)).toBe(false);
    expect(sePuedeEditarElPago({ estado: 'pendiente' }, SIN_PERMISOS_DE_PAGOS)).toBe(false);
  });
  it('anular: pendiente o aprobado, con permiso de programar', () => {
    expect(sePuedeAnularElPago({ estado: 'aprobado' }, TODOS)).toBe(true);
    expect(sePuedeAnularElPago({ estado: 'en_lote' }, TODOS)).toBe(false);
    expect(sePuedeAnularElPago({ estado: 'pendiente' }, { ...TODOS, programar: false })).toBe(false);
  });
  it('aprobar y rechazar: con permiso de aprobar', () => {
    expect(sePuedeAprobarElPago({ estado: 'pendiente' }, TODOS)).toBe(true);
    expect(sePuedeAprobarElPago({ estado: 'aprobado' }, TODOS)).toBe(false);
    expect(sePuedeRechazarElPago({ estado: 'aprobado' }, TODOS)).toBe(true);
    expect(sePuedeRechazarElPago({ estado: 'pendiente' }, { ...TODOS, aprobar: false })).toBe(false);
  });
  it('la selección múltiple: aprobar en «Por aprobar», armar lote en «Aprobados», nada sin permiso', () => {
    expect(seleccionDePestana('por_aprobar', TODOS)).toBe('aprobar');
    expect(seleccionDePestana('aprobados', TODOS)).toBe('lote');
    expect(seleccionDePestana('pagados', TODOS)).toBeNull();
    expect(seleccionDePestana('lotes', TODOS)).toBeNull();
    expect(seleccionDePestana('por_aprobar', SIN_PERMISOS_DE_PAGOS)).toBeNull();
    expect(seleccionDePestana('aprobados', { ...TODOS, ejecutar: false })).toBeNull();
  });
});

describe('selección', () => {
  const pagos = [{ id: 'a', montoCentimos: 10_050 }, { id: 'b', montoCentimos: 20_000 }, { id: 'c', montoCentimos: 1 }];
  it('suma solo lo elegido y deja fuera lo que ya no se ve', () => {
    expect(totalDeElegidos(pagos, new Set(['a', 'c']))).toBe(10_051);
    expect(totalDeElegidos(pagos, new Set())).toBe(0);
    expect(seleccionVigente(new Set(['a', 'zzz']), pagos)).toEqual(['a']);
  });
});
