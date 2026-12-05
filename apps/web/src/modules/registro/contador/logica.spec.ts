import { describe, expect, it } from 'vitest';
import type { MovimientoDto } from '@capaz/shared';
import { rangoDelMes, resumirMes } from './logica.ts';

const mov = (c: object) => ({ fecha: '2026-11-05', codigo: 'MOV-1', tipo: 'ingreso', montoCentimos: 1000, transferenciaId: null, categoriaNombre: null, cuentaNombre: 'Caja', medioDePago: 'efectivo', descripcion: null, contactoNombre: null, ...c }) as unknown as MovimientoDto;

describe('el mes para el contador', () => {
  it('cubre el mes completo, también febrero', () => {
    expect(rangoDelMes('2026-11')).toEqual({ desde: '2026-11-01', hasta: '2026-11-30' });
    expect(rangoDelMes('2028-02').hasta).toBe('2028-02-29');
  });

  it('suma lo que entró y salió sin contar las transferencias propias', () => {
    const r = resumirMes([mov({}), mov({ tipo: 'egreso', montoCentimos: 300, categoriaNombre: 'Tintas' }), mov({ transferenciaId: 't', montoCentimos: 9999 })]);
    expect(r).toMatchObject({ ingresosCentimos: 1000, egresosCentimos: 300, resultadoCentimos: 700 });
    expect(r.egresos).toEqual([{ nombre: 'Tintas', centimos: 300 }]);
    expect(r.medios).toEqual([{ nombre: 'Efectivo', centimos: 1000 }]);
  });
});
