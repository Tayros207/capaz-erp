import { describe, expect, it } from 'vitest';
import { mensajeDeSeguimiento, sePuedeCompartir, textoDeEnlace } from './logica-seguimiento.ts';

describe('seguimiento del pedido', () => {
  it('solo se comparte un pedido confirmado y vivo', () => {
    expect((['borrador', 'confirmado', 'en_proceso', 'listo', 'entregado', 'cancelado'] as const).filter(sePuedeCompartir)).toEqual(['confirmado', 'en_proceso', 'listo', 'entregado']);
  });
  it('el mensaje lleva el enlace en su propia línea', () => {
    expect(mensajeDeSeguimiento({ codigo: 'PED-1', clienteNombre: 'Rosa' }, 'https://x/p/abc')).toBe('Hola Rosa, aquí puedes ver cómo va tu pedido PED-1:\nhttps://x/p/abc');
  });
  it('dice si se abrió y hasta cuándo sirve', () => {
    const venceEn = '2027-03-01T15:00:00.000Z';
    expect(textoDeEnlace({ vistas: 0, ultimaVistaEn: null, venceEn })).toBe('Todavía no se ha abierto. Sirve hasta el 01/03/2027.');
    expect(textoDeEnlace({ vistas: 2, ultimaVistaEn: '2027-01-05T15:00:00.000Z', venceEn })).toContain('Se abrió 2 veces, la última el 05/01/2027');
  });
});
