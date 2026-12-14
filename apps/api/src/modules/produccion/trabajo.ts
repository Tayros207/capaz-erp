import type { LectorDeTrabajo } from '../../core/trabajos/registro-de-trabajos.js';
import { itemsDeOrdenes, verOrden } from './repositories/ordenes.repository.js';

/** Lo que se hizo en una orden de producción, para los documentos de Finanzas. No desglosa IGV. Solo lee. */
export const trabajoDeLaOrden: LectorDeTrabajo = {
  origenTipo: 'produccion',
  async leer(tx, ctx, id) {
    const o = await verOrden(tx, ctx, id);
    if (!o || o.estado === 'anulada') return null;
    const items = (await itemsDeOrdenes(tx, ctx, [id])).get(id) ?? [];
    if (items.length === 0) return null;
    return {
      clienteId: o.clienteId,
      detalle: {
        lineas: items.map((l) => ({
          descripcion: l.descripcion,
          unidad: l.unidad,
          cantidadMilesimas: l.cantidadMilesimas,
          precioUnitarioMilesimas: l.precioUnitarioMilesimas,
          importeCentimos: l.subtotalCentimos,
          material: l.material,
          medida: l.medida,
          colores: l.colores,
          acabado: l.acabado,
        })),
        subtotalCentimos: o.totalCentimos,
        igvCentimos: 0,
        igvPorcentaje: 0,
        totalCentimos: o.totalCentimos,
      },
    };
  },
};
