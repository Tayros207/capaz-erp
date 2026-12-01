import { describe, expect, it } from 'vitest';
import type { PedidoCompletoDto } from '@capaz/shared';
import { copiaDe } from './copia-de-pedido.ts';

const pedido = {
  clienteId: 'c1', clienteNombre: 'Ana', entregaEl: '2026-11-01', responsableId: 'u9', notas: 'urgente', igvPorcentaje: 18,
  detalle: [{ id: 'l1', productoId: null, descripcion: 'Volantes', unidad: 'millar', cantidadMilesimas: 2000, precioUnitarioMilesimas: 120_000, afectoIgv: true, material: null, medida: 'A5', colores: null, acabado: null }],
} as unknown as PedidoCompletoDto;

describe('repetir un pedido', () => {
  it('copia cliente, líneas, precios e IGV, con claves nuevas y sin lo propio del anterior', () => {
    const f = copiaDe(pedido);
    expect(f).toMatchObject({ cliente: { id: 'c1', nombre: 'Ana' }, entregaEl: '', responsableId: '', notas: '', conIgv: true });
    expect(f.lineas[0]).toMatchObject({ descripcion: 'Volantes', cantidadMilesimas: 2000, precioUnitarioMilesimas: 120_000, medida: 'A5' });
    expect(f.lineas[0]!.clave).not.toBe('l1');
  });
});
