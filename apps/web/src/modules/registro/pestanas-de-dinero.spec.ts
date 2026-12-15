import { describe, expect, it } from 'vitest';
import { pestanasDeDinero } from './pestanas-de-dinero.ts';

const SECCIONES = ['movimientos', 'por-cobrar', 'por-pagar', 'caja', 'cierre', 'antiguedad', 'papelera', 'ajustes', 'pagos'].map((id) => ({
  id, nombre: id === 'caja' ? 'Caja del día' : id, ruta: `/m/registro/${id}`,
}));
const textos = (ruta: string) => pestanasDeDinero(SECCIONES, ruta).map((p) => p.texto);

describe('pestanasDeDinero', () => {
  it('a diario muestra cuatro, con «Caja» en corto', () => {
    expect(textos('/m/registro/movimientos')).toEqual(['movimientos', 'por-cobrar', 'por-pagar', 'Caja']);
  });

  it('en una pantalla de las otras la agrega, para saber dónde se está', () => {
    expect(textos('/m/registro/cierre')).toEqual(['movimientos', 'por-cobrar', 'por-pagar', 'Caja', 'cierre']);
    expect(textos('/m/registro/papelera')).toContain('papelera');
  });

  it('Pagos sale como pestaña solo dentro de sus pantallas (la bandeja, un lote, las cuentas…)', () => {
    expect(textos('/m/registro/movimientos')).not.toContain('pagos');
    expect(textos('/m/registro/pagos')).toEqual(['movimientos', 'por-cobrar', 'por-pagar', 'Caja', 'pagos']);
    expect(textos('/m/registro/pagos/lotes/abc')).toContain('pagos');
  });
});
