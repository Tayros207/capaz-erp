import { describe, expect, it } from 'vitest';
import type { ApunteDto } from '@capaz/shared';
import type { Evento } from './logica.ts';
import { agruparPorDia, hayAlgoEn, origenDe, ordenarDelDia, puedeArchivarApunte, soloMias, tarjetaDeApunte, tarjetaDeEvento, textoDeAtraso, vistaDeHoy } from './logica-tarjetas.ts';

const HOY = '2026-12-15';
const ap = (id: string, dia: string | null, extra: Partial<ApunteDto> = {}): ApunteDto => ({
  id, titulo: id, detalle: null, dia, atrasado: false, responsableId: null, responsableNombre: null, etiqueta: null, pasos: [], enlace: null, posicion: 0, visibilidad: 'empresa', hecho: false,
  hechoEn: null, hechoPor: null, creadoPor: 'u1', creadoPorNombre: null, creadoEn: '2026-12-15T10:00:00.000Z', actualizadoEn: '2026-12-15T10:00:00.000Z', ...extra,
});
const ev = (id: string, dia: string, clase: Evento['clase'], extra: Partial<Evento> = {}): Evento => ({ id, dia, clase, titulo: id, detalle: '', ruta: `/x/${id}`, montoCentimos: null, ...extra });

describe('tarjetas de trabajo', () => {
  it('dice de dónde viene cada una', () => {
    expect(origenDe(tarjetaDeApunte(ap('a', HOY)))).toBe('Apunte');
    expect(['entrega', 'cobro', 'pago', 'llamada'].map((c) => origenDe(tarjetaDeEvento(ev('x', HOY, c as Evento['clase']))))).toEqual(['Entrega', 'Cobro', 'Pago', 'Llamada']);
  });
  it('en un día van primero las del ERP y luego los apuntes pendientes por posición y al final los hechos', () => {
    const t = [tarjetaDeApunte(ap('hecho', HOY, { hecho: true, posicion: 1 })), tarjetaDeApunte(ap('b', HOY, { posicion: 20 })), tarjetaDeEvento(ev('llamar', HOY, 'llamada')), tarjetaDeApunte(ap('a', HOY, { posicion: 10 })), tarjetaDeEvento(ev('entregar', HOY, 'entrega'))];
    expect(ordenarDelDia(t).map((x) => x.clave)).toEqual(['entrega-entregar', 'llamada-llamar', 'apunte-a', 'apunte-b', 'apunte-hecho']);
  });
  it('agrupa por día de la semana y deja los días sin nada como lista vacía', () => {
    const t = [tarjetaDeApunte(ap('a', '2026-12-16')), tarjetaDeApunte(ap('sin', null)), tarjetaDeEvento(ev('e', '2026-12-30', 'entrega'))];
    const m = agruparPorDia(t, ['2026-12-15', '2026-12-16']);
    expect([...m.keys()]).toEqual(['2026-12-15', '2026-12-16']);
    expect(m.get('2026-12-15')).toEqual([]);
    expect(m.get('2026-12-16')!.map((x) => x.clave)).toEqual(['apunte-a']);
    expect(hayAlgoEn(t, '2026-12-30')).toBe(true);
    expect(hayAlgoEn(t, '2026-12-20')).toBe(false);
  });
});

describe('vista «Hoy»', () => {
  const t = [
    tarjetaDeApunte(ap('viejo', '2026-12-10')), tarjetaDeApunte(ap('ayer', '2026-12-14')), tarjetaDeApunte(ap('hecho-ayer', '2026-12-14', { hecho: true })),
    tarjetaDeEvento(ev('entrega-tarde', '2026-12-12', 'entrega')), tarjetaDeEvento(ev('cobro-viejo', '2026-12-01', 'cobro')),
    tarjetaDeApunte(ap('hoy', HOY)), tarjetaDeEvento(ev('cobro-hoy', HOY, 'cobro')),
  ];
  const v = vistaDeHoy(t, HOY);
  it('atrasado = entregas y apuntes sin hacer de días anteriores, lo más viejo primero', () => {
    expect(v.atrasadas.map((x) => x.clave)).toEqual(['apunte-viejo', 'entrega-entrega-tarde', 'apunte-ayer']);
  });
  it('lo de hoy trae el ERP y los apuntes', () => {
    expect(v.deHoy.map((x) => x.clave)).toEqual(['cobro-cobro-hoy', 'apunte-hoy']);
  });
});

describe('mis cosas y atraso', () => {
  it('deja mis apuntes y mis entregas; los cobros, pagos y llamadas no tienen responsable', () => {
    const t = [tarjetaDeApunte(ap('mio', HOY, { responsableId: 'u1' })), tarjetaDeApunte(ap('ajeno', HOY, { responsableId: 'u2' })), tarjetaDeApunte(ap('nadie', HOY)),
      tarjetaDeEvento(ev('e1', HOY, 'entrega', { responsableId: 'u1' })), tarjetaDeEvento(ev('e2', HOY, 'entrega', { responsableId: 'u2' })), tarjetaDeEvento(ev('c', HOY, 'cobro', { responsableId: 'u1' }))];
    expect(soloMias(t, 'u1').map((x) => x.clave)).toEqual(['apunte-mio', 'entrega-e1']);
  });
  it('cuenta los días de atraso', () => {
    expect(textoDeAtraso('2026-12-14', HOY)).toBe('Atrasado 1 día');
    expect(textoDeAtraso('2026-12-10', HOY)).toBe('Atrasado 5 días');
    expect(textoDeAtraso(HOY, HOY)).toBe('');
    expect(textoDeAtraso(null, HOY)).toBe('');
  });
  it('archiva quien lo creó o un administrador', () => {
    expect(puedeArchivarApunte({ creadoPor: 'u1' }, { usuarioId: 'u1', rol: 'member' })).toBe(true);
    expect(puedeArchivarApunte({ creadoPor: 'u1' }, { usuarioId: 'u2', rol: 'member' })).toBe(false);
    expect(puedeArchivarApunte({ creadoPor: 'u1' }, { usuarioId: 'u2', rol: 'admin' })).toBe(true);
    expect(puedeArchivarApunte({ creadoPor: 'u1' }, { usuarioId: 'u2', rol: 'owner' })).toBe(true);
    expect(puedeArchivarApunte({ creadoPor: 'u1' }, { usuarioId: 'u2', rol: null })).toBe(false);
  });
});
