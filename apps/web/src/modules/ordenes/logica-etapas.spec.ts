import { describe, expect, it } from 'vitest';
import type { EtapaDePedidoDto } from '@capaz/shared';
import { agruparEtapas, avisoDeArchivada, destinoAlArchivar, hayLugarParaOtraEtapa, lugarAlMover, sePuedeArchivar, textoParaArchivar, validarNombreDeEtapa } from './logica-etapas.ts';

const e = (id: string, nombre: string, estado: EtapaDePedidoDto['estado'], posicion: number, activa = true): EtapaDePedidoDto => ({ id, nombre, estado, posicion, activa });
const ETAPAS = [
  e('l', 'Listo para entregar', 'listo', 0), e('i', 'Impresión', 'en_proceso', 1), e('d', 'Diseño', 'en_proceso', 0), e('v', 'Vieja', 'en_proceso', 2, false), e('c', 'Por empezar', 'confirmado', 0),
];

describe('ajustes de etapas', () => {
  const grupos = agruparEtapas(ETAPAS);
  const proceso = grupos.find((g) => g.estado === 'en_proceso')!;

  it('agrupa por estado en el orden del tablero, con todos los estados aunque estén vacíos', () => {
    expect(grupos.map((g) => g.titulo)).toEqual(['Confirmado', 'En proceso', 'Listo', 'Entregado']);
    expect(proceso.etapas.map((x) => x.nombre)).toEqual(['Diseño', 'Impresión']);
    expect(grupos.find((g) => g.estado === 'entregado')!.etapas).toEqual([]);
  });

  it('nunca deja archivar la única etapa de un estado', () => {
    expect(sePuedeArchivar(proceso)).toBe(true);
    expect(sePuedeArchivar(grupos.find((g) => g.estado === 'listo')!)).toBe(false);
  });

  it('los pedidos de la etapa archivada pasan a la primera que queda', () => {
    expect(destinoAlArchivar(proceso.etapas[0]!, proceso)?.nombre).toBe('Impresión');
    expect(destinoAlArchivar(proceso.etapas[1]!, proceso)?.nombre).toBe('Diseño');
    expect(textoParaArchivar(proceso.etapas[1]!, proceso)).toContain('pasarán a «Diseño»');
  });

  it('dice cuántos pedidos pasaron y adónde', () => {
    const base = { etapa: { nombre: 'Impresión' }, destino: { nombre: 'Diseño' } };
    expect(avisoDeArchivada({ ...base, pedidosMovidos: 0 })).toBe('Etapa «Impresión» archivada. No había pedidos en ella.');
    expect(avisoDeArchivada({ ...base, pedidosMovidos: 1 })).toBe('Etapa «Impresión» archivada. 1 pedido pasó a «Diseño».');
    expect(avisoDeArchivada({ ...base, pedidosMovidos: 3 })).toBe('Etapa «Impresión» archivada. 3 pedidos pasaron a «Diseño».');
  });

  it('sube y baja de a un lugar y no se sale de su estado', () => {
    expect(lugarAlMover(proceso, 'i', 'subir')).toBe(0);
    expect(lugarAlMover(proceso, 'd', 'subir')).toBeNull();
    expect(lugarAlMover(proceso, 'd', 'bajar')).toBe(1);
    expect(lugarAlMover(proceso, 'i', 'bajar')).toBeNull();
    expect(lugarAlMover(proceso, 'zz', 'bajar')).toBeNull();
  });

  it('valida el nombre: obligatorio, con tope y sin repetir en el estado', () => {
    expect(validarNombreDeEtapa('  ', proceso)).toBe('Escribe el nombre de la etapa.');
    expect(validarNombreDeEtapa('x'.repeat(61), proceso)).toContain('hasta 60');
    expect(validarNombreDeEtapa('diseño', proceso)).toBe('Ya hay una etapa «diseño» en «En proceso».');
    expect(validarNombreDeEtapa('Diseño', proceso, 'd')).toBeUndefined();
    expect(validarNombreDeEtapa('Laminado', proceso)).toBeUndefined();
  });

  it('avisa cuando ya no caben más etapas activas', () => {
    expect(hayLugarParaOtraEtapa(ETAPAS)).toBe(true);
    expect(hayLugarParaOtraEtapa(Array.from({ length: 40 }, (_, i) => e(`x${i}`, `E${i}`, 'en_proceso', i)))).toBe(false);
  });
});
