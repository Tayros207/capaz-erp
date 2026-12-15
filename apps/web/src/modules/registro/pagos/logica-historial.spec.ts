import { describe, expect, it } from 'vitest';
import { ACCIONES_DE_PAGO } from '@capaz/shared';
import { ACCIONES_FILTRABLES, argumentosDeHistorial, HISTORIAL_SIN_FILTROS, nombreDePersona, textoDeAccion, textoDeEvento, TEXTO_DE_ACCION } from './logica-historial.ts';

describe('historial', () => {
  it('toda acción del servidor tiene su texto en español', () => {
    for (const a of ACCIONES_DE_PAGO) expect(TEXTO_DE_ACCION[a], a).toBeTruthy();
    expect(ACCIONES_FILTRABLES).toHaveLength(ACCIONES_DE_PAGO.length);
  });
  it('una acción desconocida se muestra tal cual en vez de romper', () => {
    expect(textoDeAccion('algo_nuevo')).toBe('algo_nuevo');
  });
  it('el hecho lleva su motivo recortado, o nada', () => {
    expect(textoDeEvento({ accion: 'rechazado', motivo: ' El monto no coincide ' })).toEqual({ titulo: 'Pago rechazado', detalle: 'El monto no coincide' });
    expect(textoDeEvento({ accion: 'aprobado', motivo: null }).detalle).toBeNull();
  });
  it('los filtros viajan solo si se llenaron, y un rango al revés no', () => {
    expect(argumentosDeHistorial(HISTORIAL_SIN_FILTROS, 25)).toEqual({ limite: 25 });
    expect(argumentosDeHistorial({ accion: 'pagado', pagoId: 'p1', desde: '2026-12-01', hasta: '2026-12-15' }, 25, 'c')).toEqual({ limite: 25, accion: 'pagado', pagoId: 'p1', desde: '2026-12-01', hasta: '2026-12-15', cursor: 'c' });
    expect(argumentosDeHistorial({ ...HISTORIAL_SIN_FILTROS, desde: '2026-12-15', hasta: '2026-12-01' }, 25)).toEqual({ limite: 25 });
  });
});

describe('nombreDePersona', () => {
  const miembros = [{ personaId: 'u2', nombre: 'Carla Ríos' }];
  it('dice «Tú» para la sesión, el nombre si se conoce y nunca un identificador', () => {
    expect(nombreDePersona('u1', 'u1', miembros)).toBe('Tú');
    expect(nombreDePersona('u2', 'u1', miembros)).toBe('Carla Ríos');
    expect(nombreDePersona('u3', 'u1', miembros)).toBe('Otra persona');
    expect(nombreDePersona('u2', 'u1', undefined)).toBe('Otra persona');
    expect(nombreDePersona(null, 'u1', miembros)).toBe('—');
  });
});
