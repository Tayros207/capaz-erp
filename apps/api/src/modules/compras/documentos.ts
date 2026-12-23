import type { FuenteDeDocumentosDeCompra } from '../../core/documentos-de-compra/registro-de-documentos.js';
import { aDocumentoDeCompras } from './herramientas/operaciones-mapeo.js';
import { facturasEntre } from './repositories/operaciones.repository.js';

/** Cómo se leen las facturas y boletas de Compras para el registro de compras del mes (lo arma Finanzas). */
export const DOCUMENTOS_DE_COMPRAS: FuenteDeDocumentosDeCompra = {
  modulo: 'compras',
  permiso: 'compras:ver',
  leer: async (tx, ctx, rango) => (await facturasEntre(tx, ctx, rango)).map(aDocumentoDeCompras),
};
