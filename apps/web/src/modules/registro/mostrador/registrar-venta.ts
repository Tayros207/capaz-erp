import type { Opcion } from '../../../shared/ui/logica-selector.ts';
import { crearDeuda, crearDeudaConAdelanto, registrarMovimiento } from '../api.ts';
import type { MedioDePago } from '../logica.ts';
import { argumentosDeFiado } from './fiado.ts';
import { argumentosDeVenta, cuentaDelCarrito, type Linea } from './logica.ts';

export type Venta = {
  codigo: string;
  fecha: string;
  totalCentimos: number;
  recibidoCentimos: number | null;
  medio: MedioDePago;
  cliente: string | null;
  lineas: ReturnType<typeof cuentaDelCarrito>['lineas'];
  /** Solo si se fio: lo que quedó debiendo. */
  fiado: { deudaId: string; debeCentimos: number; aCuentaCentimos: number; venceEn: string | null } | null;
};

export type Pago = { medio: MedioDePago; cuentaId: string | undefined; cliente: Opcion | null } & (
  | { fiado: false; recibidoCentimos: number | null }
  | { fiado: true; cliente: Opcion; aCuentaCentimos: number; venceEn: string | null }
);

type Resultado = { venta: Venta } | { error: string };
const FALLO = 'No se pudo registrar la venta.';

const datosDeLaVenta = (carrito: readonly Linea[], pago: Pago) => {
  const { lineas, totalCentimos } = cuentaDelCarrito(carrito);
  return { lineas, totalCentimos, medio: pago.medio, cliente: pago.cliente?.nombre ?? null };
};

async function anotarFiado(carrito: readonly Linea[], pago: Pago & { fiado: true }): Promise<Resultado> {
  const pedido = argumentosDeFiado(carrito, { contactoId: pago.cliente.id, aCuentaCentimos: pago.aCuentaCentimos, medioDePago: pago.medio, cuentaId: pago.cuentaId, venceEn: pago.venceEn });
  const r = pedido.herramienta === 'deuda_crear' ? await crearDeuda(pedido.args) : await crearDeudaConAdelanto(pedido.args);
  if ('error' in r) return { error: r.error.mensaje };
  if (!r.ok || !('datos' in r)) return { error: FALLO };
  const deuda = 'deuda' in r.datos ? r.datos.deuda : r.datos;
  const base = datosDeLaVenta(carrito, pago);
  const fiado = { deudaId: deuda.id, debeCentimos: base.totalCentimos - pago.aCuentaCentimos, aCuentaCentimos: pago.aCuentaCentimos, venceEn: pago.venceEn };
  return { venta: { ...base, codigo: deuda.codigo, fecha: deuda.fecha, recibidoCentimos: null, fiado } };
}

/** Cobrada al momento es un ingreso; fiada es una deuda por cobrar. */
export async function anotarVenta(carrito: readonly Linea[], pago: Pago): Promise<Resultado> {
  if (pago.fiado) return anotarFiado(carrito, pago);
  const r = await registrarMovimiento(argumentosDeVenta(carrito, pago.medio, pago.cuentaId, pago.cliente?.id));
  if ('error' in r) return { error: r.error.mensaje };
  if (!r.ok || !('datos' in r)) return { error: FALLO };
  return { venta: { ...datosDeLaVenta(carrito, pago), codigo: r.datos.codigo, fecha: r.datos.fecha, recibidoCentimos: pago.recibidoCentimos, fiado: null } };
}
