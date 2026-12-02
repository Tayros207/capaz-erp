import { describe, expect, it } from 'vitest';
import { planDe } from './maquinas.js';
import { tarjetasDeMaquinas } from './pendientes-de-maquinas.js';

const maquina = (id: string, cadaDias: number | null, desdeEl: string, paradaDesde: string | null = null) => ({
  id, nombre: id, paradaDesde, motivoParada: paradaDesde ? 'rodillo' : null, ...planDe({ cadaDias, desdeEl, ultimoPreventivo: null }, '2027-03-10'),
});

describe('máquinas en «Mi día»', () => {
  it('solo salen las paradas, las atrasadas y las que tocan en estos días', () => {
    const t = tarjetasDeMaquinas([maquina('al-dia', 90, '2027-03-01'), maquina('sin-plan', null, '2027-03-01'), maquina('vencida', 30, '2027-02-01'), maquina('hoy', 30, '2027-02-08'), maquina('pronto', 30, '2027-02-13'), maquina('parada', null, '2027-03-01', '2027-03-08')]);
    expect(t.map((x) => [x.entidad.id, x.urgencia, x.detalle])).toEqual([
      ['vencida', 'atrasado', 'Mantenimiento atrasado 7 días'],
      ['hoy', 'hoy', 'Hoy le toca mantenimiento'],
      ['pronto', 'pronto', 'Le toca mantenimiento en 5 días'],
      ['parada', 'atrasado', 'Parada desde el 08/03: rodillo'],
    ]);
  });
});
