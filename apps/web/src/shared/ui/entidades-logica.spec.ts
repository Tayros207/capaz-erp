import { describe, expect, it } from 'vitest';
import { inicialesDe, rutaDeEntidad, tonoDeEstado } from './entidades-logica.ts';

describe('entidades compartidas', () => {
  it('lleva cada entidad a su ficha', () => {
    expect(rutaDeEntidad('cliente', 'a1')).toBe('/clientes/a1');
    expect(rutaDeEntidad('pedido', 'p1')).toBe('/m/ordenes/p1');
    expect(rutaDeEntidad('orden_trabajo', 'o1')).toBe('/m/produccion/o1');
    expect(rutaDeEntidad('articulo', 'a1')).toBe('/m/insumos/articulos/a1');
    expect(rutaDeEntidad('oportunidad', 'op1')).toBe('/m/crm/oportunidades/op1');
    expect(rutaDeEntidad('borrador', 'b1')).toBe('/bandeja/b1');
    expect(rutaDeEntidad('deuda', 'd1')).toBe('/m/registro/deudas/d1');
    expect(rutaDeEntidad('movimiento', 'm1')).toBe('/m/registro/movimientos/m1');
    expect(rutaDeEntidad('producto', 'r1')).toBe('/productos/r1');
    expect(rutaDeEntidad('cotizacion', 'c1')).toBe('/m/cotizador/cotizaciones/c1');
    // No es una ficha: la tarjeta «toca pagar al personal» lleva a la lista de pagos.
    expect(rutaDeEntidad('pagos_personal', 'por-pagar')).toBe('/m/personal/pagos');
  });
  it('un aviso de tributos lleva a donde se resuelve', () => {
    expect(rutaDeEntidad('tributo', 'mes:2026-11')).toBe('/tributos?mes=2026-11');
    expect(rutaDeEntidad('tributo', 'ventas:2026-12')).toBe('/comprobantes?ver=ventas&mes=2026-12');
    expect(rutaDeEntidad('tributo', 'compras:2026-12')).toBe('/comprobantes?mes=2026-12');
    expect(rutaDeEntidad('tributo', 'empresa')).toBe('/ajustes/empresa');
  });
  it('saca iniciales', () => {
    expect(inicialesDe('Ana María Pérez')).toBe('AM');
    expect(inicialesDe('  ')).toBe('?');
  });
  it('da el mismo tono a un mismo estado', () => {
    expect(tonoDeEstado('Pagada')).toBe('exito');
    expect(tonoDeEstado('Vencida')).toBe('peligro');
    expect(tonoDeEstado('Pendiente')).toBe('aviso');
    expect(tonoDeEstado('En producción')).toBe('info');
    expect(tonoDeEstado('Aceptada')).toBe('exito');
    expect(tonoDeEstado('Emitida')).toBe('info');
    expect(tonoDeEstado('Otro')).toBe('neutro');
  });
});
