import { describe, expect, it } from 'vitest';
import { conceptoConTrabajo, deudaConTrabajo, idsDePedidos, movimientoConTrabajo, textoDelTrabajo } from './logica-trabajos.ts';

const trabajos = new Map([['p1', '500 volantes A5']]);
const trabajo = (descripcion: string) => ({ descripcion, ficha: null });

describe('qué trabajo es un pedido', () => {
  it('la primera línea, cuántas más hay y sin textos interminables', () => {
    expect(textoDelTrabajo({ trabajo: trabajo('  500 volantes\n A5 '), lineas: 1 })).toBe('500 volantes A5');
    expect(textoDelTrabajo({ trabajo: trabajo('Banner'), lineas: 3 })).toBe('Banner (+2 más)');
    expect(textoDelTrabajo({ trabajo: trabajo('x'.repeat(300)), lineas: 1 })).toHaveLength(120);
    expect(textoDelTrabajo({ trabajo: null, lineas: 0 })).toBeNull();
  });

  it('se antepone solo al concepto que no dice nada; lo escrito a mano vale', () => {
    expect(conceptoConTrabajo('Pedido PED-PRI-2026-0031', '500 volantes')).toBe('500 volantes · Pedido PED-PRI-2026-0031');
    expect(conceptoConTrabajo('Pedido de la boda de Ana', '500 volantes')).toBe('Pedido de la boda de Ana');
    expect(conceptoConTrabajo('Pedido PED-PRI-2026-0031', undefined)).toBe('Pedido PED-PRI-2026-0031');
  });

  it('en un abono y en una deuda de pedido; lo demás queda igual', () => {
    const abono = { descripcion: 'Cobro al confirmar el pedido', deudaConcepto: 'Pedido PED-1', deudaPedidoId: 'p1' };
    expect(movimientoConTrabajo(abono, trabajos).deudaConcepto).toBe('500 volantes A5 · Pedido PED-1');
    const importado = { ...abono, descripcion: 'Cobro: volantes de la campaña' };
    expect(movimientoConTrabajo(importado, trabajos)).toBe(importado);
    const suelto = { ...abono, deudaPedidoId: null };
    expect(movimientoConTrabajo(suelto, trabajos)).toBe(suelto);
    expect(deudaConTrabajo({ origenTipo: 'pedido', origenId: 'p1', concepto: 'Pedido PED-1' }, trabajos).concepto).toBe('500 volantes A5 · Pedido PED-1');
    expect(deudaConTrabajo({ origenTipo: 'compra', origenId: 'p1', concepto: 'Pedido PED-1' }, trabajos).concepto).toBe('Pedido PED-1');
  });

  it('los ids sin repetir ni vacíos', () => {
    expect(idsDePedidos(['b', null, 'a', 'b', undefined])).toEqual(['a', 'b']);
  });
});
