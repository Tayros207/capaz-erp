import type { Sesion } from '../../../core/herramientas/http-de-pruebas.js';
import { aprobar, deudaPorPagar, programar, type Equipo } from './pruebas-de-pagos.js';
import { datosDe } from './pruebas-de-registro.js';

// Ayudantes de las pruebas de los lotes de pago (solo los importan los `*.int.spec.ts`).

/** Un archivo `data:` con el contenido de `bytes` y el tipo dicho. */
export const archivoDe = (tipo: string, bytes: Buffer, nombre = 'comprobante'): { nombre: string; dataUrl: string } => ({ nombre, dataUrl: `data:${tipo};base64,${bytes.toString('base64')}` });

export const BYTES_PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('datos-de-prueba')]);
export const BYTES_PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF');
export const PNG = archivoDe('image/png', BYTES_PNG, 'voucher.png');
export const PDF = archivoDe('application/pdf', BYTES_PDF, 'factura.pdf');

export type Marco = { E: Equipo; proveedor: string; cuenta: string; caja: string };

/** Una cuenta de Dinero (la principal) para que los pagos salgan de algún lado. */
export async function cajaDe(s: Sesion): Promise<string> {
  await datosDe(s, 'registro_iniciar');
  return (await datosDe(s, 'cuenta_crear', { nombre: 'BCP Soles empresa', tipo: 'banco', saldoInicialCentimos: 5_000_000 })).id;
}

/** Un pago programado por `quien` sobre una deuda nueva, y aprobado por `aprueba` (una persona distinta). Devuelve el pago aprobado. */
export async function pagoAprobado(m: Pick<Marco, 'proveedor' | 'cuenta'>, quien: Sesion, aprueba: Sesion, monto: number, extra: Record<string, unknown> = {}): Promise<any> {
  const deuda = await deudaPorPagar(quien, m.proveedor, monto, 12);
  const pago = (await programar(quien, { deudaId: deuda.id, cuentaDestinoId: m.cuenta, confirmarDuplicado: true, ...extra })).pago;
  const r = await aprobar(aprueba, [pago.id]);
  if (r.omitidos.length > 0) throw new Error(`No se pudo aprobar: ${JSON.stringify(r.omitidos)}`);
  return { ...r.pagos[0], deudaId: deuda.id };
}

export const armar = (s: Sesion, ids: string[], extra: Record<string, unknown> = {}): Promise<any> => datosDe(s, 'lote_armar', { pagoIds: ids, ...extra });
