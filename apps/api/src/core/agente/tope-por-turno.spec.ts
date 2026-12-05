import { exito } from '@capaz/shared';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { herramientaDePrueba } from '../herramientas/pruebas.js';
import { atenderLlamada } from './atender-llamada.js';
import type { ContextoDeLlamada, EstadoDelTurno } from './tipos-del-turno.js';

// El tope por turno de las herramientas que salen a un servicio externo (`maximoPorTurno`).

function turno() {
  let ejecutadas = 0;
  const h = herramientaDePrueba({ nombre: 'fuera', criticidad: 'lectura', entrada: z.strictObject({}), ejecutar: async () => exito({}) });
  const conTope = { ...h, maximoPorTurno: 2 };
  const estado: EstadoDelTurno = {
    texto: '', corte: null, uso: { entrada: 0, salida: 0, cache: 0, costoMicrousd: 0, rondas: 0 }, herramientas: [], acciones: [], borradores: [], intentos: [],
    escrituras: 0, escriturasDeDinero: 0, vistas: new Set(), confirmaciones: new Map(), direccionesVistas: new Map(), fallosDeArgumentos: new Map(),
    contenidoExterno: [], fuentesGuardadas: new Set(),
  };
  const c = {
    estado,
    ronda: 1,
    indice: 0,
    entrada: { modo: 'directa', turnoId: 't', origen: 'texto', mensaje: '', ctx: { permisos: [], modulos: [] } },
    dep: { registro: { todas: () => [conTope], obtener: () => conTope }, emitir: () => undefined, anotar: async () => undefined, ejecutar: async () => ((ejecutadas += 1), exito({})) },
  } as unknown as ContextoDeLlamada;
  const llamar = () => atenderLlamada(c, { id: 'x', type: 'function', function: { name: 'fuera', arguments: '{}' } });
  return { llamar, ejecutadas: () => ejecutadas };
}

describe('tope por turno', () => {
  it('pasado el máximo, la llamada no se ejecuta y el modelo recibe el motivo', async () => {
    const t = turno();
    await t.llamar();
    await t.llamar();
    const tercera = await t.llamar();
    expect(t.ejecutadas()).toBe(2);
    expect(tercera).toContain('Ya llamaste 2 veces');
  });
});
