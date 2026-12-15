import { describe, expect, it } from 'vitest';
import { ESTADOS_CON_ETAPA_DE_PEDIDO } from '@capaz/shared';
import {
  ETAPAS_POR_DEFECTO,
  activasDeEstado,
  destinoAlArchivar,
  estadoConEtapa,
  etapaEfectiva,
  notaDeCambioDeEtapa,
  ordenConEtapaEn,
  ordenarEtapas,
  planDeMovimiento,
  problemaParaArchivar,
  type EtapaViva,
} from './etapas.js';

const e = (id: string, nombre: string, estado: EtapaViva['estado'], posicion: number, activa = true): EtapaViva => ({ id, nombre, estado, posicion, activa });
const diseno = e('d', 'Diseño', 'en_proceso', 0);
const prueba = e('p', 'Prueba de color', 'en_proceso', 1);
const impresion = e('i', 'Impresión', 'en_proceso', 2);
const empezar = e('c', 'Por empezar', 'confirmado', 0);
const listo = e('l', 'Listo para entregar', 'listo', 0);
const entregado = e('e', 'Entregado', 'entregado', 0);
const todas = [entregado, impresion, listo, diseno, empezar, prueba];

describe('las etapas por defecto', () => {
  it('cubren cada estado del tablero, con nombres distintos y lugares seguidos desde 0', () => {
    for (const estado of ESTADOS_CON_ETAPA_DE_PEDIDO) {
      const de = ETAPAS_POR_DEFECTO.filter((x) => x.estado === estado);
      expect(de.length, estado).toBeGreaterThan(0);
      expect(de.map((x) => x.posicion)).toEqual(de.map((_, i) => i));
    }
    expect(new Set(ETAPAS_POR_DEFECTO.map((x) => x.nombre)).size).toBe(ETAPAS_POR_DEFECTO.length);
    expect(ETAPAS_POR_DEFECTO.filter((x) => x.estado === 'en_proceso').map((x) => x.nombre)).toEqual(['Diseño', 'Prueba de color', 'Impresión', 'Acabado']);
  });
});

describe('ordenar y elegir etapas', () => {
  it('se ordenan por estado (confirmado a entregado) y por lugar', () => {
    expect(ordenarEtapas(todas).map((x) => x.id)).toEqual(['c', 'd', 'p', 'i', 'l', 'e']);
  });

  it('las activas de un estado no incluyen las archivadas ni las de otros estados', () => {
    const conArchivada = [...todas, e('x', 'Vieja', 'en_proceso', 0, false)];
    expect(activasDeEstado(conArchivada, 'en_proceso').map((x) => x.id)).toEqual(['d', 'p', 'i']);
    expect(activasDeEstado(conArchivada, 'borrador')).toEqual([]);
  });

  it('solo confirmado, en proceso, listo y entregado llevan etapa', () => {
    expect(['borrador', 'cancelado'].some((s) => estadoConEtapa(s as never))).toBe(false);
    expect(ESTADOS_CON_ETAPA_DE_PEDIDO.every((s) => estadoConEtapa(s))).toBe(true);
  });
});

describe('la etapa de un pedido (D4)', () => {
  it('un pedido sin etapa está en la primera activa de su estado', () => {
    expect(etapaEfectiva('en_proceso', null, todas)?.id).toBe('d');
    expect(etapaEfectiva('confirmado', null, todas)?.id).toBe('c');
    expect(etapaEfectiva('entregado', null, todas)?.id).toBe('e');
  });

  it('la guardada manda si sigue activa y es de su estado', () => {
    expect(etapaEfectiva('en_proceso', 'i', todas)?.id).toBe('i');
  });

  it('una etapa guardada que ya no le corresponde (archivada o de otro estado) cae en la primera de su estado', () => {
    expect(etapaEfectiva('en_proceso', 'x', [...todas, e('x', 'Vieja', 'en_proceso', 1, false)])?.id).toBe('d');
    expect(etapaEfectiva('listo', 'i', todas)?.id).toBe('l');
  });

  it('borrador y cancelado no tienen etapa; un estado sin etapas activas tampoco', () => {
    expect(etapaEfectiva('borrador', 'd', todas)).toBeNull();
    expect(etapaEfectiva('cancelado', null, todas)).toBeNull();
    expect(etapaEfectiva('listo', null, [diseno])).toBeNull();
  });
});

describe('planDeMovimiento', () => {
  it('a otra etapa del mismo estado solo cambia la etapa', () => {
    expect(planDeMovimiento('en_proceso', 'd', impresion)).toEqual({ ok: true, accion: 'solo_etapa' });
  });

  it('a la misma etapa en que ya está no hace nada', () => {
    expect(planDeMovimiento('en_proceso', 'd', diseno)).toEqual({ ok: true, accion: 'nada' });
  });

  it('a una etapa de otro estado cambia el estado (las reglas del avance las comprueba el estado)', () => {
    expect(planDeMovimiento('en_proceso', 'd', listo)).toEqual({ ok: true, accion: 'con_estado', estadoNuevo: 'listo' });
    expect(planDeMovimiento('listo', 'l', diseno)).toEqual({ ok: true, accion: 'con_estado', estadoNuevo: 'en_proceso' });
  });

  it('una etapa archivada no recibe pedidos', () => {
    const r = planDeMovimiento('en_proceso', 'd', e('x', 'Vieja', 'en_proceso', 0, false));
    expect(r).toMatchObject({ ok: false });
    expect((r as { motivo: string }).motivo).toContain('archivada');
  });

  it('un borrador no se mueve; un cancelado, tampoco; un entregado no cambia de etapa pero sí está en la suya', () => {
    expect(planDeMovimiento('borrador', null, diseno)).toMatchObject({ ok: false });
    expect(planDeMovimiento('cancelado', null, diseno)).toMatchObject({ ok: false });
    expect(planDeMovimiento('entregado', 'e', e('e2', 'Archivo', 'entregado', 1))).toMatchObject({ ok: false });
    expect(planDeMovimiento('entregado', 'e', entregado)).toEqual({ ok: true, accion: 'nada' });
  });
});

describe('archivar una etapa', () => {
  it('se puede si queda otra activa en su estado, y los pedidos pasan a la primera que queda', () => {
    expect(problemaParaArchivar(diseno, todas)).toBeNull();
    expect(destinoAlArchivar(diseno, todas)?.id).toBe('p');
    expect(destinoAlArchivar(impresion, todas)?.id).toBe('d');
  });

  it('no se archiva la única etapa activa de un estado', () => {
    expect(problemaParaArchivar(listo, todas)).toContain('única etapa');
    expect(problemaParaArchivar(diseno, [diseno, e('x', 'Vieja', 'en_proceso', 1, false)])).toContain('única etapa');
    expect(destinoAlArchivar(listo, todas)).toBeNull();
  });

  it('una ya archivada no se archiva otra vez', () => {
    expect(problemaParaArchivar(e('x', 'Vieja', 'en_proceso', 0, false), todas)).toContain('ya está archivada');
  });
});

describe('ordenConEtapaEn', () => {
  it('pone una etapa existente en el lugar pedido', () => {
    expect(ordenConEtapaEn(['a', 'b', 'c', 'd'], 'a', 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(ordenConEtapaEn(['a', 'b', 'c', 'd'], 'd', 0)).toEqual(['d', 'a', 'b', 'c']);
  });

  it('una nueva sin lugar va al final y con lugar entra ahí; un lugar de más la deja al final', () => {
    expect(ordenConEtapaEn(['a', 'b'], 'n', undefined)).toEqual(['a', 'b', 'n']);
    expect(ordenConEtapaEn(['a', 'b'], 'n', 1)).toEqual(['a', 'n', 'b']);
    expect(ordenConEtapaEn(['a', 'b'], 'n', 99)).toEqual(['a', 'b', 'n']);
  });

  it('una existente sin lugar se queda donde está', () => {
    expect(ordenConEtapaEn(['a', 'b', 'c'], 'b', undefined)).toEqual(['a', 'b', 'c']);
  });
});

describe('notaDeCambioDeEtapa', () => {
  it('dice de qué etapa a cuál', () => {
    expect(notaDeCambioDeEtapa('Diseño', 'Impresión')).toBe('«Diseño» → «Impresión»');
    expect(notaDeCambioDeEtapa(null, 'Diseño')).toBe('Sin etapa → «Diseño»');
  });
});
