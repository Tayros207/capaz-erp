import type { DocumentoDeCompras } from '../contratos/compras-operaciones.js';
import type { ComprobanteDto } from '../contratos/registro-comprobantes.js';

// Ejemplos para las pruebas de tributos: un comprobante y un documento de Compras completos, que cada prueba cambia.

export const RUC_DE_PRUEBA = '20100070970';

export const comprobanteDePrueba = (c: Partial<ComprobanteDto> = {}): ComprobanteDto => ({
  id: 'c1', sentido: 'venta', tipo: '01', serie: 'F001', numero: '1', fechaEmision: '2026-12-10', fechaVencimiento: null, contactoId: 'k1', contactoNombre: 'Cliente SAC', contactoDocumentoTipo: 'ruc', contactoDocumentoNumero: RUC_DE_PRUEBA,
  baseCentimos: 10_000, igvCentimos: 1_800, noGravadoCentimos: 0, totalCentimos: 11_800, moneda: 'PEN', tipoCambioMilesimas: null, modificaTipo: null, modificaSerie: null, modificaNumero: null, origenTipo: null, origenId: null,
  conRucDelComprador: null, contactoEsNuevoRus: false, primeroId: c.id ?? 'c1', notas: null, estado: 'vigente', motivoAnulacion: null, anulacion: null, creadoEn: '2026-12-10T10:00:00.000Z', periodo: (c.fechaEmision ?? '2026-12-10').slice(0, 7), ...c,
});

export const documentoDePrueba = (d: Partial<DocumentoDeCompras> = {}): DocumentoDeCompras => ({
  id: 'f1', proveedorId: 'p1', proveedorNombre: 'Papelera', proveedorEsNuevoRus: false, tipo: '01', conRucDelComprador: null, serie: 'E001', numero: '77', comprobante: 'E001-77', fecha: '2026-12-05', moneda: 'PEN',
  subtotalCentimos: 5_000, igvCentimos: 900, totalCentimos: 5_900, anuladoEn: null, ...d,
});
