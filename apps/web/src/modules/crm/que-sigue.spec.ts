import { describe, expect, it } from 'vitest';
import { diasSinMoverse, queSigueDeVenta } from './que-sigue.ts';

const AHORA = new Date('2026-12-01T12:00:00Z');
const venta = (c: object) => ({ estado: 'abierta', actividadesPendientes: 0, ultimaActividadEn: '2026-11-30T12:00:00Z', clienteNombre: 'Café Qori', motivoPerdida: null, ...c }) as Parameters<typeof queSigueDeVenta>[0];

describe('qué sigue en una venta por cerrar', () => {
  it('cuenta los días sin moverse', () => {
    expect(diasSinMoverse('2026-11-21T12:00:00Z', AHORA)).toBe(10);
  });

  it('sin nada anotado pide el siguiente contacto, y alarma si se enfría', () => {
    expect(queSigueDeVenta(venta({}), AHORA)).toMatchObject({ tono: 'aviso', titulo: '¿Cuándo le vuelves a hablar a Café Qori?' });
    expect(queSigueDeVenta(venta({ ultimaActividadEn: '2026-11-01T12:00:00Z' }), AHORA)).toMatchObject({ tono: 'peligro', titulo: 'Hace 30 días que nadie la toca' });
  });

  it('con pendientes, ganada o perdida dice lo que toca', () => {
    expect(queSigueDeVenta(venta({ actividadesPendientes: 2 }), AHORA).titulo).toBe('Tienes 2 cosas por hacer');
    expect(queSigueDeVenta(venta({ estado: 'ganada' }), AHORA).tono).toBe('exito');
    expect(queSigueDeVenta(venta({ estado: 'perdida', motivoPerdida: 'Precio' }), AHORA).texto).toBe('Motivo: Precio');
  });
});
