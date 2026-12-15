import { describe, expect, it } from 'vitest';
import type { ApunteDto } from '@capaz/shared';
import { apuntesDelDia, aplicarMovimiento, posicionEntre, vecinasAlMoverUno, vecinasAlSoltarSobre } from './logica-orden.ts';

const ap = (id: string, dia: string | null, posicion: number, hecho = false): ApunteDto => ({
  id, titulo: id, detalle: null, dia, atrasado: false, responsableId: null, responsableNombre: null, etiqueta: null, pasos: [], enlace: null, posicion, visibilidad: 'empresa', hecho,
  hechoEn: null, hechoPor: null, creadoPor: 'u1', creadoPorNombre: null, creadoEn: '2026-12-15T10:00:00.000Z', actualizadoEn: '2026-12-15T10:00:00.000Z',
});
const LISTA = [ap('c', '2026-12-15', 30), ap('a', '2026-12-15', 10), ap('h', '2026-12-15', 5, true), ap('b', '2026-12-15', 20), ap('z', '2026-12-16', 1), ap('s', null, 1)];

describe('orden de los apuntes', () => {
  it('ordena un día con los pendientes primero y los hechos al final', () => {
    expect(apuntesDelDia(LISTA, '2026-12-15').map((a) => a.id)).toEqual(['a', 'b', 'c', 'h']);
    expect(apuntesDelDia(LISTA, null).map((a) => a.id)).toEqual(['s']);
  });
  it('subir deja el apunte antes de la vecina de arriba y bajar, después de la de abajo', () => {
    const dia = apuntesDelDia(LISTA, '2026-12-15');
    expect(vecinasAlMoverUno(dia, 'b', 'subir')).toEqual({ antesDeId: 'a' });
    expect(vecinasAlMoverUno(dia, 'b', 'bajar')).toEqual({ despuesDeId: 'c' });
  });
  it('en los extremos no hay a dónde ir, y un hecho no se mezcla con los pendientes', () => {
    const dia = apuntesDelDia(LISTA, '2026-12-15');
    expect(vecinasAlMoverUno(dia, 'a', 'subir')).toBeNull();
    expect(vecinasAlMoverUno(dia, 'c', 'bajar')).toBeNull();
    expect(vecinasAlMoverUno(dia, 'h', 'subir')).toBeNull();
    expect(vecinasAlMoverUno(dia, 'no-existe', 'subir')).toBeNull();
  });
  it('soltar sobre otra tarjeta la pone justo antes; sobre sí misma, nada', () => {
    expect(vecinasAlSoltarSobre('a', 'c')).toEqual({ antesDeId: 'c' });
    expect(vecinasAlSoltarSobre('a', 'a')).toBeNull();
  });
  it('calcula la posición entre vecinas', () => {
    expect([posicionEntre(10, 20), posicionEntre(20, null), posicionEntre(null, 5), posicionEntre(null, null)]).toEqual([15, 21, 4, 0]);
  });
  it('pinta el movimiento: a otro día al final, o entre dos vecinas', () => {
    const alOtroDia = aplicarMovimiento(LISTA, 'a', { dia: '2026-12-16' });
    expect(apuntesDelDia(alOtroDia, '2026-12-16').map((a) => a.id)).toEqual(['z', 'a']);
    const entre = aplicarMovimiento(LISTA, 'c', { antesDeId: 'b' });
    expect(apuntesDelDia(entre, '2026-12-15').map((a) => a.id)).toEqual(['a', 'c', 'b', 'h']);
    const despues = aplicarMovimiento(LISTA, 'a', { despuesDeId: 'b' });
    expect(apuntesDelDia(despues, '2026-12-15').map((a) => a.id)).toEqual(['b', 'a', 'c', 'h']);
  });
  it('al llevarlo a «sin fecha» queda sin día y no es atrasado', () => {
    const r = aplicarMovimiento([{ ...ap('a', '2026-12-10', 1), atrasado: true }], 'a', { dia: null });
    expect(r[0]).toMatchObject({ dia: null, atrasado: false });
  });
});
