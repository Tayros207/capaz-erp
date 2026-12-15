import type { ConfigDePagosDto, CuentaDeProveedorDto, EventoDePagoDto, PagoDto } from '@capaz/shared';
import { codigoDeDeuda, codigoDePago } from '../domain/codigos.js';
import { aprobacionesNecesarias } from '../domain/pagos-aprobacion.js';
import type { ConfigDePagos } from '../repositories/pagos-config.repository.js';
import type { EventoDePago } from '../repositories/pagos-eventos.repository.js';
import type { CuentaConProveedor } from '../repositories/cuentas-de-proveedor.repository.js';
import type { PagoCompleto } from '../repositories/pagos.repository.js';

// Fila → DTO de los pagos a proveedores. Ninguno lleva el número de una cuenta: solo banco, tipo, últimos 4, titular y estado.

const iso = (f: Date | null): string | null => (f ? f.toISOString() : null);

export const aCuentaDeProveedorDto = (f: CuentaConProveedor): CuentaDeProveedorDto => ({
  id: f.id,
  proveedorId: f.proveedorId,
  proveedorNombre: f.proveedorNombre,
  banco: f.banco as CuentaDeProveedorDto['banco'],
  tipoNumero: f.tipoNumero as CuentaDeProveedorDto['tipoNumero'],
  ultimos4: f.ultimos4,
  titular: f.titular,
  moneda: f.moneda as CuentaDeProveedorDto['moneda'],
  estado: f.estado as CuentaDeProveedorDto['estado'],
  reemplazaAId: f.reemplazaAId,
  creadaPor: f.creadaPor,
  creadaEn: f.creadaEn.toISOString(),
  verificadaPor: f.verificadaPor,
  verificadaEn: iso(f.verificadaEn),
  inactivadaEn: iso(f.inactivadaEn),
  motivoInactivacion: f.motivoInactivacion,
});

export const aPagoDto = (f: PagoCompleto, config: ConfigDePagos): PagoDto => ({
  id: f.id,
  codigo: codigoDePago(f.anio, f.numero),
  numero: f.numero,
  anio: f.anio,
  deudaId: f.deudaId,
  deudaCodigo: codigoDeDeuda(f.deudaTipo as 'por_pagar', f.deudaAnio, f.deudaNumero),
  deudaSaldoCentimos: f.deudaTotalCentimos - f.deudaAbonadoCentimos,
  proveedorId: f.proveedorId,
  proveedorNombre: f.proveedorNombre,
  concepto: f.concepto,
  montoCentimos: f.montoCentimos,
  moneda: f.moneda as PagoDto['moneda'],
  venceEn: f.venceEn,
  estado: f.estado as PagoDto['estado'],
  cuentaDestino: f.cuenta && {
    id: f.cuenta.id,
    banco: f.cuenta.banco as CuentaDeProveedorDto['banco'],
    tipoNumero: f.cuenta.tipoNumero as CuentaDeProveedorDto['tipoNumero'],
    ultimos4: f.cuenta.ultimos4,
    titular: f.cuenta.titular,
    moneda: f.cuenta.moneda as CuentaDeProveedorDto['moneda'],
    estado: f.cuenta.estado as CuentaDeProveedorDto['estado'],
  },
  aprobadores: f.aprobadores,
  aprobacionesNecesarias: aprobacionesNecesarias(f.montoCentimos, config.limites[f.moneda as PagoDto['moneda']], config.unSoloUsuario),
  loteId: f.loteId,
  movimientoId: f.movimientoId,
  aprobadoEn: iso(f.aprobadoEn),
  pagadoEn: iso(f.pagadoEn),
  rechazadoPor: f.rechazadoPor,
  rechazadoEn: iso(f.rechazadoEn),
  motivoRechazo: f.motivoRechazo,
  anuladoPor: f.anuladoPor,
  anuladoEn: iso(f.anuladoEn),
  motivoAnulacion: f.motivoAnulacion,
  creadoPor: f.creadoPor,
  creadoEn: f.creadoEn.toISOString(),
});

export const aEventoDePagoDto = (f: EventoDePago): EventoDePagoDto => ({
  id: f.id,
  entidad: f.entidad as EventoDePagoDto['entidad'],
  pagoId: f.pagoId,
  loteId: f.loteId,
  cuentaId: f.cuentaId,
  accion: f.accion as EventoDePagoDto['accion'],
  estadoAnterior: f.estadoAnterior,
  estadoNuevo: f.estadoNuevo,
  usuarioId: f.usuarioId,
  motivo: f.motivo,
  datos: (f.datos ?? {}) as Record<string, unknown>,
  creadoEn: f.creadoEn.toISOString(),
});

export const aConfigDePagosDto = (c: ConfigDePagos): ConfigDePagosDto => ({
  unSoloUsuario: c.unSoloUsuario,
  horarios: c.horarios,
  monedas: (['PEN', 'USD'] as const).map((moneda) => ({ moneda, ...c.limites[moneda] })),
  actualizadoPor: c.actualizadoPor,
  actualizadoEn: iso(c.actualizadoEn),
});
