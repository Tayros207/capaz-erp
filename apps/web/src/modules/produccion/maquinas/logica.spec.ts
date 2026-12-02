import { describe, expect, it } from 'vitest';
import type { MaquinaDeTallerDto } from '@capaz/shared';
import { argumentosDeAlta, estadoDe, formularioDeMaquina, ordenarMaquinas } from './logica.ts';

const m = (nombre: string, extra: Partial<MaquinaDeTallerDto> = {}): MaquinaDeTallerDto => ({
  id: nombre, nombre, detalle: null, cadaDias: 90, desdeEl: '2027-01-01', paradaDesde: null, motivoParada: null, ultimoPreventivo: null,
  proximo: '2027-04-01', situacion: 'al_dia', diasParaElProximo: 22, archivadaEn: null, ...extra,
});

describe('máquinas', () => {
  it('dice en palabras cómo está cada una; parada manda sobre el plan', () => {
    expect(estadoDe(m('a')).frase).toBe('Le toca el 01/04/2027');
    expect(estadoDe(m('b', { situacion: 'vencido', diasParaElProximo: -1 })).frase).toBe('Mantenimiento atrasado 1 día (tocaba el 01/04/2027)');
    expect(estadoDe(m('c', { situacion: 'vencido', paradaDesde: '2027-03-02', motivoParada: 'rodillo' }))).toMatchObject({ insignia: 'Parada', frase: 'Parada desde el 02/03/2027: rodillo' });
    expect(estadoDe(m('d', { situacion: 'sin_plan', proximo: null, diasParaElProximo: null })).insignia).toBe('Sin aviso');
  });

  it('pone primero lo que hay que atender', () => {
    const lista = [m('al día'), m('sin plan', { situacion: 'sin_plan', proximo: null }), m('vencida', { situacion: 'vencido' }), m('parada', { paradaDesde: '2027-03-01' }), m('pronto', { situacion: 'pronto' })];
    expect(ordenarMaquinas(lista).map((x) => x.nombre)).toEqual(['parada', 'vencida', 'pronto', 'al día', 'sin plan']);
  });

  it('«No avisar» va sin periodicidad y la fecha vacía se omite', () => {
    const a = argumentosDeAlta({ ...formularioDeMaquina(null), nombre: ' Guillotina ', cadaDias: '0' });
    expect(a).toEqual({ nombre: 'Guillotina', detalle: null, cadaDias: null });
  });
});
