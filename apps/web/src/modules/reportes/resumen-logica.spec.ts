import { describe, expect, it } from 'vitest';
import type { Yo } from '@capaz/shared';
import { partesPorCategoria, veDinero, vePedidos } from './resumen-logica.ts';

const yo = (alcance: 'todos' | 'propios', permisos: string[]): Yo => ({
  usuario: { id: 'u', nombre: 'Ana', correo: 'a@b.pe' }, empresa: { id: 'e', nombre: 'Imprenta', rol: 'member' }, empresas: [], puedeCrearEmpresas: false, permisos, operador: false,
  modulos: ['registro', 'ordenes'].map((codigo) => ({
    codigo, nombre: codigo, descripcion: 'd', familia: 'finanzas' as const, orden: 0, acento: 'gris', icono: codigo, enConstruccion: false, secciones: [],
    acceso: { codigo, motivo: 'activo' as const, visible: true, puedeEntrar: true, puedeEscribir: true, nivel: 'completo' as const, alcance, diasDePrueba: null },
  })),
});

const categoria = (nombre: string, totalCentimos: number, tipo = 'egreso') => ({ nombre, tipo, totalCentimos });

describe('quién ve cada parte del resumen', () => {
  it('exige el permiso y ver todo, no solo lo propio', () => {
    expect(veDinero(yo('todos', ['registro:reportes']))).toBe(true);
    expect(veDinero(yo('todos', ['registro:ver']))).toBe(false);
    expect(veDinero(yo('propios', ['registro:reportes']))).toBe(false);
    expect(vePedidos(yo('todos', ['ordenes:ver']))).toBe(true);
    expect(vePedidos(null)).toBe(false);
  });
});

describe('partesPorCategoria', () => {
  it('ordena de mayor a menor, solo del tipo pedido, con el largo sobre la mayor', () => {
    const partes = partesPorCategoria([categoria('Luz', 5000), categoria('Papel', 20000), categoria('Ventas', 90000, 'ingreso')], 'egreso');
    expect(partes).toEqual([{ nombre: 'Papel', totalCentimos: 20000, largo: 100 }, { nombre: 'Luz', totalCentimos: 5000, largo: 25 }]);
  });

  it('junta en «Otras» lo que pasa de cinco, salvo que solo sobre una', () => {
    const seis = [60, 50, 40, 30, 20, 10].map((n) => categoria(`c${n}`, n));
    expect(partesPorCategoria(seis, 'egreso').map((p) => p.nombre)).toEqual(['c60', 'c50', 'c40', 'c30', 'c20', 'c10']);
    const siete = [...seis, categoria('c5', 5)];
    expect(partesPorCategoria(siete, 'egreso').at(-1)).toMatchObject({ nombre: 'Otras', totalCentimos: 15 });
  });

  it('sin nada de ese tipo no hay barras', () => expect(partesPorCategoria([], 'ingreso')).toEqual([]));
});
