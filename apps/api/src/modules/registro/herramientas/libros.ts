import { mesesDelAnio, rangoDelMes, registroDeCompras, registroDeVentas, type ComprobanteDto, type DocumentoDeCompras, type FilaDeRegistro, type LecturaDeCompras } from '@capaz/shared';
import type { RegistroDeDocumentosDeCompra } from '../../../core/documentos-de-compra/registro-de-documentos.js';
import type { ContextoDeHerramienta } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { comprobantesDesde, documentosDeContactos } from '../repositories/comprobantes.repository.js';
import { aComprobanteDto } from './comprobantes-herramientas.js';

// Los registros de ventas y de compras de un año, leídos en el servidor y armados con la misma lógica que la pantalla de la
// declaración (`@capaz/shared`): por eso la cifra es la misma.

export type Libros = {
  comprobantes: ComprobanteDto[];
  documentos: DocumentoDeCompras[];
  /** Qué pasó con las facturas y boletas del módulo Compras. */
  compras: LecturaDeCompras;
  recortado: boolean;
  ventasDe: (mes: string) => FilaDeRegistro[];
  comprasDe: (mes: string) => FilaDeRegistro[];
};

/** Lee desde el año anterior: una compra se puede declarar hasta doce meses después de emitida. Cada mes toma solo lo suyo. */
export async function leerLibros(tx: Transaccion, ctx: ContextoDeHerramienta, fuente: RegistroDeDocumentosDeCompra, anio: number): Promise<Libros> {
  const { items, recortado } = await comprobantesDesde(tx, ctx, `${anio - 1}-01-01`);
  const comprobantes = items.map(aComprobanteDto);
  const { lectura, documentos } = await fuente.leer(tx, ctx, { desde: `${anio - 1}-01-01`, hasta: `${anio}-12-31` });
  const contactos = await documentosDeContactos(tx, ctx, documentos.map((d) => d.proveedorId));
  return {
    comprobantes,
    documentos,
    compras: lectura,
    recortado,
    ventasDe: (mes) => registroDeVentas(comprobantes, rangoDelMes(mes)),
    comprasDe: (mes) => registroDeCompras(comprobantes, documentos, contactos, rangoDelMes(mes)),
  };
}

export const comprasDelAnio = (l: Libros, anio: number): FilaDeRegistro[] => mesesDelAnio(anio).flatMap((mes) => l.comprasDe(mes));

/** Lo que hay que decir junto a cualquier cifra que salga de los libros. */
export function avisosDeLibros(l: Pick<Libros, 'compras' | 'recortado'>): string[] {
  return [
    ...(l.compras === 'sin_acceso' ? ['No incluye las facturas y boletas registradas en Compras: no tienes acceso a ese módulo.'] : []),
    ...(l.recortado ? ['Hay demasiados comprobantes para sumarlos de una vez: la cifra puede quedarse corta.'] : []),
  ];
}
