import type { LectorDeTrabajo } from '../../core/trabajos/registro-de-trabajos.js';
import { lineasDe, verPedido } from './repositories/pedidos.repository.js';

/** Lo que se hizo en un pedido, para los documentos de Finanzas (la constancia de cancelación). Solo lee. */
export const trabajoDelPedido: LectorDeTrabajo = {
  origenTipo: 'pedido',
  async leer(tx, ctx, id) {
    // Sin filtro de alcance: quien pregunta ya tiene delante la cuenta que nació de este pedido.
    const p = await verPedido(tx, ctx, id, { alcance: 'todos' });
    if (!p || p.estado === 'cancelado') return null;
    const lineas = await lineasDe(tx, ctx, id);
    if (lineas.length === 0) return null;
    return {
      clienteId: p.clienteId,
      detalle: {
        lineas: lineas.map((l) => ({
          descripcion: l.descripcion,
          unidad: l.unidad,
          cantidadMilesimas: l.cantidadMilesimas,
          precioUnitarioMilesimas: l.precioUnitarioMilesimas,
          importeCentimos: l.importeCentimos,
          material: l.material,
          medida: l.medida,
          colores: l.colores,
          acabado: l.acabado,
        })),
        subtotalCentimos: p.subtotalCentimos,
        igvCentimos: p.igvCentimos,
        igvPorcentaje: p.igvPorcentaje,
        totalCentimos: p.totalCentimos,
      },
    };
  },
};
