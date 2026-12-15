import { and, desc, eq, sql } from 'drizzle-orm';
import type { TipoDeComprobanteDePago } from '@capaz/shared';
import { registroPagoComprobantes } from '../../../db/esquema/registro-pagos.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';

// Comprobantes de los pagos: solo se agregan (disparador de la 0051). El archivo pesa hasta 150 KB: las listas lo traen solo si
// se pide (`conArchivo`).

export type ComprobanteDePago = {
  id: string;
  pagoId: string;
  tipo: string;
  numeroDeOperacion: string | null;
  archivoNombre: string | null;
  archivoTipo: string | null;
  archivoCaracteres: number | null;
  archivoDataUrl: string | null;
  subidoPor: string;
  subidoEn: Date;
};

export type DatosDeComprobante = {
  pagoId: string;
  tipo: TipoDeComprobanteDePago;
  numeroDeOperacion: string | null;
  archivo: { nombre: string; dataUrl: string } | null;
};

const c = registroPagoComprobantes;

function columnas(conArchivo: boolean) {
  return {
    id: c.id,
    pagoId: c.pagoId,
    tipo: c.tipo,
    numeroDeOperacion: c.numeroDeOperacion,
    archivoNombre: c.archivoNombre,
    archivoTipo: sql<string | null>`substring(${c.archivoDataUrl} from '^data:([^;]+);')`,
    archivoCaracteres: sql<number | null>`length(${c.archivoDataUrl})`,
    archivoDataUrl: conArchivo ? c.archivoDataUrl : sql<string | null>`null`,
    subidoPor: c.subidoPor,
    subidoEn: c.subidoEn,
  };
}

export async function insertarComprobante(tx: Transaccion, ctx: ContextoDeEmpresa, d: DatosDeComprobante): Promise<string> {
  const [fila] = await tx
    .insert(c)
    .values({
      tenantId: ctx.empresaId,
      pagoId: d.pagoId,
      tipo: d.tipo,
      numeroDeOperacion: d.numeroDeOperacion,
      archivoDataUrl: d.archivo?.dataUrl ?? null,
      archivoNombre: d.archivo?.nombre ?? null,
      subidoPor: ctx.usuarioId,
    })
    .returning({ id: c.id });
  if (!fila) throw new Error('No se pudo guardar el comprobante.');
  return fila.id;
}

/** Los comprobantes del pago, del más reciente al más antiguo. */
export async function comprobantesDelPago(tx: Transaccion, ctx: ContextoDeEmpresa, pagoId: string, conArchivo: boolean): Promise<ComprobanteDePago[]> {
  const filas = await tx
    .select(columnas(conArchivo))
    .from(c)
    .where(and(eq(c.tenantId, ctx.empresaId), eq(c.pagoId, pagoId)))
    .orderBy(desc(c.subidoEn), desc(c.id));
  return filas.map((f) => ({ ...f, archivoCaracteres: f.archivoCaracteres === null ? null : Number(f.archivoCaracteres) }));
}

export async function verComprobante(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<ComprobanteDePago | null> {
  const [f] = await tx.select(columnas(false)).from(c).where(and(eq(c.tenantId, ctx.empresaId), eq(c.id, id)));
  return f ? { ...f, archivoCaracteres: f.archivoCaracteres === null ? null : Number(f.archivoCaracteres) } : null;
}
