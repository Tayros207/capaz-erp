import { describe, expect, it } from 'vitest';
import { accionesRapidas, datoDelCliente, normalizar } from './paleta-logica.ts';

describe('paleta de comandos', () => {
  it('normaliza tildes y mayúsculas', () => {
    expect(normalizar('  Cotización Ñandú ')).toBe('cotizacion nandu');
  });
  it('solo ofrece accesos de módulos que el menú trae', () => {
    expect(accionesRapidas(['/inicio', '/clientes'])).toEqual([]);
    const r = accionesRapidas(['/m/ordenes']).map((a) => a.ruta);
    expect(r).toContain('/m/ordenes/nuevo');
    expect(r.some((x) => x.startsWith('/m/registro'))).toBe(false);
  });
});

describe('el dato que acompaña a un cliente encontrado', () => {
  const cliente = { documentoNumero: '46781234', telefono: '987654321' };
  it('es el teléfono cuando se busca por teléfono', () => {
    expect(datoDelCliente(cliente, '987 654 321')).toBe('987654321');
  });
  it('si no, su documento, y a falta de él el teléfono', () => {
    expect(datoDelCliente(cliente, '46781234')).toBe('46781234');
    expect(datoDelCliente(cliente, 'rosa')).toBe('46781234');
    expect(datoDelCliente({ documentoNumero: null, telefono: '987654321' }, 'rosa')).toBe('987654321');
    expect(datoDelCliente({ documentoNumero: null, telefono: null }, 'rosa')).toBe('');
  });
});
