import { describe, expect, it } from 'vitest';
import type { FilaDeRegistro } from '../contador/declaracion/registros.ts';
import { avisoDeParecida, avisoDeReemplazo, facturaParecida } from './parecidas.ts';

const RUC = '20100070970';
const deCompras = (c: Partial<FilaDeRegistro> = {}) => ({ id: 'f1', fuente: 'compras', anulado: false, tipo: '01', serie: 'E001', numero: '00077', contactoId: 'p2', contacto: 'Papelera Andina', documentoTipo: 'ruc', documentoNumero: RUC, ...c }) as FilaDeRegistro;
const fila = (comprobante: string, tercero: { id: string; nombre: string; detalle?: string } | null = null) => ({ comprobante, tercero });

describe('la factura ya está en Compras', () => {
  it('con el mismo proveedor, cuenta una sola vez; el número se compara sin ceros ni mayúsculas', () => {
    const p = facturaParecida(fila('e001-77', { id: 'p2', nombre: 'Papelera Andina' }), [deCompras()]);
    expect(p).toMatchObject({ mismoProveedor: true, factura: { id: 'f1' } });
    expect(avisoDeParecida(p!)).toEqual({ tono: 'info', texto: 'E001-00077 ya está en Compras: al anotarla aquí cuenta una sola vez, con lo que anotes.' });
    expect(avisoDeReemplazo(p!.factura)).toBe('E001-00077 ya estaba en Compras: ahora cuenta una sola vez, con lo que anotaste.');
  });

  it('un proveedor creado dos veces se reconoce por su RUC', () => {
    expect(facturaParecida(fila('E001-77', { id: 'otro', nombre: 'Papelera Andina SAC', detalle: RUC }), [deCompras()])?.mismoProveedor).toBe(true);
  });

  it('con otro proveedor, o sin elegir todavía, avisa de quién es la de Compras', () => {
    for (const tercero of [{ id: 'p9', nombre: 'Insumos Norte' }, null]) {
      const p = facturaParecida(fila('E001-77', tercero), [deCompras()]);
      expect(p?.mismoProveedor).toBe(false);
      expect(avisoDeParecida(p!)).toEqual({ tono: 'aviso', texto: 'En Compras, E001-00077 es de Papelera Andina. Si es la misma factura, elige ese proveedor para que no cuente dos veces.' });
    }
  });

  it('no avisa si no hay una factura de Compras con ese número, si lo escrito no se entiende o si ya es un comprobante', () => {
    expect(facturaParecida(fila('E001-78'), [deCompras()])).toBeNull();
    expect(facturaParecida(fila('E002-77'), [deCompras()])).toBeNull();
    expect(facturaParecida(fila('sin número'), [deCompras()])).toBeNull();
    expect(facturaParecida(fila('E001-77'), [deCompras({ fuente: 'comprobante' })])).toBeNull();
    expect(facturaParecida(fila('E001-77'), [deCompras({ anulado: true })])).toBeNull();
  });
});
