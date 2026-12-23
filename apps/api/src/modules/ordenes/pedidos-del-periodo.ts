import type { FuenteDePedidos } from '../../core/pedidos-del-periodo/registro-de-pedidos.js';
import { codigoDePedido } from './domain/pedido.js';
import { pedidosVendidosEntre } from './repositories/pedidos-del-periodo.repository.js';

/** Cómo se leen las ventas de un periodo, para saber cuáles no tienen comprobante (lo cuenta Finanzas). */
export const PEDIDOS_DEL_PERIODO: FuenteDePedidos = {
  modulo: 'ordenes',
  permiso: 'ordenes:ver',
  leer: async (tx, ctx, rango) => (await pedidosVendidosEntre(tx, ctx, rango)).map(({ serie, anio, numero, ...p }) => ({ ...p, codigo: codigoDePedido(serie, anio, numero) })),
};
