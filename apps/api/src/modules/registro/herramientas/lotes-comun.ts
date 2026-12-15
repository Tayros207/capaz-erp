import { rechazo, type LoteDePagoDto, type PagoDto } from '@capaz/shared';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { codigoDeLote, codigoDePago } from '../domain/codigos.js';
import type { EstadoDeDeuda } from '../domain/deuda.js';
import type { EstadoDePago } from '../domain/pagos-estados.js';
import { revisarLoteTrasCambio, type EstadoDeLote, type PagoParaArmar } from '../domain/pagos-lotes.js';
import { verCuenta as verCuentaDeProveedor } from '../repositories/cuentas-de-proveedor.repository.js';
import { bloquearLote, cambiarLote, verLote, type LoteCompleto } from '../repositories/lotes-de-pago.repository.js';
import type { ConfigDePagos } from '../repositories/pagos-config.repository.js';
import { anotarEvento } from '../repositories/pagos-eventos.repository.js';
import { pagosDelLote, type PagoCompleto } from '../repositories/pagos.repository.js';
import { comoCuentaParaPagar, sqlAhora } from './pagos-comun.js';
import { aPagoDto } from './pagos-mapeo.js';

// Lo que comparten las herramientas de los lotes de pago.

export const ID_DE_LOTE_DE_EJEMPLO = '0192f0c4-7b1e-7000-8000-0000000000d1';
export const noExisteLote = () => rechazo('no_encontrado', 'No existe ese lote.');

const iso = (f: Date | null): string | null => (f ? f.toISOString() : null);

export const aLoteDto = (f: LoteCompleto): LoteDePagoDto => ({
  id: f.id,
  codigo: codigoDeLote(f.anio, f.numero),
  numero: f.numero,
  anio: f.anio,
  fecha: f.fecha,
  estado: f.estado as LoteDePagoDto['estado'],
  moneda: f.moneda as LoteDePagoDto['moneda'],
  totalCentimos: f.totalCentimos,
  cantidadDePagos: f.cantidadDePagos,
  cantidadPagados: f.cantidadPagados,
  totalPagadoCentimos: f.totalPagadoCentimos,
  cuentaId: f.cuentaId,
  cuentaNombre: f.cuentaNombre,
  cuentaPagadora: { alias: f.cuentaPagadoraAlias, banco: f.cuentaPagadoraBanco, ultimos4: f.cuentaPagadoraUltimos4 },
  exportadoPor: f.exportadoPor,
  exportadoEn: iso(f.exportadoEn),
  cerradoEn: iso(f.cerradoEn),
  anuladoPor: f.anuladoPor,
  anuladoEn: iso(f.anuladoEn),
  motivoAnulacion: f.motivoAnulacion,
  creadoPor: f.creadoPor,
  creadoEn: f.creadoEn.toISOString(),
});

/** Cada pago, con su cuenta de destino tal como está ahora, para que el dominio la vuelva a comprobar. */
export async function comoPagosParaArmar(tx: Transaccion, ctx: ContextoDeEmpresa, pagos: readonly PagoCompleto[]): Promise<PagoParaArmar[]> {
  const cuentas = new Map<string, Awaited<ReturnType<typeof verCuentaDeProveedor>>>();
  const salida: PagoParaArmar[] = [];
  for (const p of pagos) {
    if (p.cuentaDestinoId && !cuentas.has(p.cuentaDestinoId)) cuentas.set(p.cuentaDestinoId, await verCuentaDeProveedor(tx, ctx, p.cuentaDestinoId));
    salida.push({
      codigo: codigoDePago(p.anio, p.numero),
      estado: p.estado as EstadoDePago,
      montoCentimos: p.montoCentimos,
      moneda: p.moneda as 'PEN',
      proveedorId: p.proveedorId,
      deudaEstado: p.deudaEstado as EstadoDeDeuda,
      deudaTipo: p.deudaTipo,
      cuenta: comoCuentaParaPagar(p.cuentaDestinoId ? (cuentas.get(p.cuentaDestinoId) ?? null) : null),
    });
  }
  return salida;
}

/** Los pagos del lote ya guardado, listos para responder (quien acaba de cambiarlo puede verlos, sea cual sea su alcance). */
export async function pagosDelLoteComoDtos(tx: Transaccion, ctx: ContextoDeEmpresa, loteId: string, config: ConfigDePagos): Promise<PagoDto[]> {
  return (await pagosDelLote(tx, ctx, loteId, null)).map((f) => aPagoDto(f, config));
}

export async function loteComoDto(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<LoteDePagoDto> {
  const f = await verLote(tx, ctx, id, null);
  if (!f) throw new Error('El lote guardado no se pudo leer.');
  return aLoteDto(f);
}

/**
 * Pone al día el lote después de que un pago entró, salió o se pagó: recalcula su total y, si ya no queda ningún pago en lote,
 * lo cierra (si hay pagados) o lo anula (si se quedó vacío). Debe llamarse con el lote bloqueado.
 */
export async function ponerAlDiaElLote(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<LoteCompleto> {
  const lote = await bloquearLote(tx, ctx, id, null);
  if (!lote) throw new Error('El lote no se pudo leer.');
  const vivos: EstadoDeLote[] = ['armado', 'exportado'];
  if (!vivos.includes(lote.estado as EstadoDeLote)) return lote;
  const enLote = lote.cantidadDePagos - lote.cantidadPagados;
  const revision = revisarLoteTrasCambio(enLote, lote.cantidadPagados);
  const total = lote.totalVivoCentimos;
  const anterior = lote.estado as EstadoDeLote;
  if (revision === 'cerrar') {
    await cambiarLote(tx, ctx, id, vivos, { estado: 'cerrado', cerradoEn: sqlAhora(), totalCentimos: total });
    await anotarEvento(tx, ctx, { entidad: 'lote', loteId: id, accion: 'lote_cerrado', estadoAnterior: anterior, estadoNuevo: 'cerrado', datos: { pagados: lote.cantidadPagados, totalCentimos: total } });
  } else if (revision === 'anular') {
    const motivo = 'El lote se quedó sin pagos.';
    await cambiarLote(tx, ctx, id, vivos, { estado: 'anulado', anuladoPor: ctx.usuarioId, anuladoEn: sqlAhora(), motivoAnulacion: motivo, totalCentimos: 0 });
    await anotarEvento(tx, ctx, { entidad: 'lote', loteId: id, accion: 'lote_anulado', estadoAnterior: anterior, estadoNuevo: 'anulado', motivo, datos: { automatico: true } });
  } else if (total !== lote.totalCentimos) {
    await cambiarLote(tx, ctx, id, vivos, { totalCentimos: total });
  }
  const final = await verLote(tx, ctx, id, null);
  if (!final) throw new Error('El lote no se pudo leer.');
  return final;
}
