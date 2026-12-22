import { EVENTOS, formatearSoles } from '@capaz/shared';
import { and, eq } from 'drizzle-orm';
import { proponerBorrador, retirarBorradores } from '../../core/borradores/proponer.js';
import type { Consumidor } from '../../core/eventos/tipos.js';
import { borradores } from '../../db/esquema/core-automatizaciones.js';
import type { Transaccion } from '../../infra/database/con-empresa.js';
import { normalizarNombre } from './domain/catalogos.js';
import { codigoDeMovimiento } from './domain/codigos.js';
import { categoriaConNombre } from './repositories/categorias.repository.js';
import { movimientoVivoDeOrigen } from './repositories/movimientos.repository.js';

// Consumidores de los eventos de Personal (docs/PLAN-PAGOS-DE-PERSONAL.md §3.5). Regla R5: solo leen las tablas de
// Dinero y PROPONEN en la bandeja; la caja la mueve la persona que aprueba. Los eventos de pago no dicen a quién se pagó.

type Contexto = Parameters<Consumidor['manejar']>[1];

const hayPendiente = async (tx: Transaccion, ctx: Contexto, herramienta: string, origenRef: string): Promise<boolean> => {
  const [fila] = await tx
    .select({ id: borradores.id })
    .from(borradores)
    .where(and(eq(borradores.tenantId, ctx.empresaId), eq(borradores.herramienta, herramienta), eq(borradores.origenRef, origenRef), eq(borradores.estado, 'pendiente')))
    .limit(1);
  return fila !== undefined;
};

/** Un pago al personal ya entregado propone su egreso en «Sueldos». Si todo se fue en adelantos (monto cero), nada. */
export const registroPagoPersonalPagado: Consumidor = {
  nombre: 'registro_pago_personal_pagado',
  modulo: 'registro',
  evento: 'pago_personal.pagado',
  async manejar(e, ctx, tx) {
    const carga = EVENTOS['pago_personal.pagado'].parse(e.carga);
    if (carga.montoCentimos <= 0) return;
    const origenRef = `pago_personal:${carga.pagoId}`;
    // Dos entregas del mismo evento no duplican: ni otro borrador ni un egreso que ya exista.
    if ((await hayPendiente(tx, ctx, 'movimiento_registrar', origenRef)) || (await movimientoVivoDeOrigen(tx, ctx, origenRef))) return;
    const sueldos = await categoriaConNombre(tx, ctx, 'egreso', normalizarNombre('Sueldos'));
    await proponerBorrador(tx, {
      herramienta: 'movimiento_registrar',
      args: { tipo: 'egreso', montoCentimos: carga.montoCentimos, fecha: carga.fecha, categoriaId: sueldos?.id, medioDePago: carga.medioDePago, descripcion: `Pago de personal ${carga.codigo}`, origen: 'modulo', origenRef },
      resumen: `Registrar el egreso de ${formatearSoles(carga.montoCentimos)} por el pago de personal ${carga.codigo}`,
      origen: 'modulo',
      origenRef,
      propuestoPor: 'sistema',
    });
  },
};

/**
 * Lo que se anuló en Personal ya no debe mover la caja: si el movimiento seguía propuesto, se retira; si ya se registró,
 * se propone anularlo con prioridad alta (una sola vez). Sin movimiento ni propuesta, no hace nada.
 */
async function deshacerMovimiento(tx: Transaccion, ctx: Contexto, d: { origenRef: string; que: string; clase: 'egreso' | 'ingreso' }): Promise<void> {
  await retirarBorradores(tx, { herramienta: 'movimiento_registrar', origenRef: d.origenRef, motivo: `Se anuló ${d.que}`, resueltoPor: 'sistema' });
  const vivo = await movimientoVivoDeOrigen(tx, ctx, d.origenRef);
  if (!vivo || (await hayPendiente(tx, ctx, 'movimiento_anular', d.origenRef))) return;
  await proponerBorrador(tx, {
    herramienta: 'movimiento_anular',
    args: { id: vivo.id, motivo: `Se anuló ${d.que}` },
    resumen: `Anular el ${d.clase} ${codigoDeMovimiento(vivo.anio, vivo.numero)}: se anuló ${d.que}`,
    origen: 'modulo',
    origenRef: d.origenRef,
    prioridad: 'alta',
    propuestoPor: 'sistema',
  });
}

export const registroPagoPersonalAnulado: Consumidor = {
  nombre: 'registro_pago_personal_anulado',
  modulo: 'registro',
  evento: 'pago_personal.anulado',
  async manejar(e, ctx, tx) {
    const carga = EVENTOS['pago_personal.anulado'].parse(e.carga);
    await deshacerMovimiento(tx, ctx, { origenRef: `pago_personal:${carga.pagoId}`, que: `el pago de personal ${carga.codigo}`, clase: 'egreso' });
  },
};

/** Antes nadie escuchaba este evento: el egreso de un adelanto anulado se quedaba en Dinero. */
export const registroAdelantoAnulado: Consumidor = {
  nombre: 'registro_adelanto_anulado',
  modulo: 'registro',
  evento: 'adelanto.anulado',
  async manejar(e, ctx, tx) {
    const carga = EVENTOS['adelanto.anulado'].parse(e.carga);
    await deshacerMovimiento(tx, ctx, { origenRef: `adelanto:${carga.adelantoId}`, que: 'el adelanto de sueldo', clase: 'egreso' });
  },
};

/** Lo que una persona devuelve de un adelanto entra a caja: propone el ingreso en «Otros ingresos». */
export const registroAdelantoDevuelto: Consumidor = {
  nombre: 'registro_adelanto_devuelto',
  modulo: 'registro',
  evento: 'adelanto.devuelto',
  async manejar(e, ctx, tx) {
    const carga = EVENTOS['adelanto.devuelto'].parse(e.carga);
    const origenRef = `devolucion_adelanto:${carga.devolucionId}`;
    if ((await hayPendiente(tx, ctx, 'movimiento_registrar', origenRef)) || (await movimientoVivoDeOrigen(tx, ctx, origenRef))) return;
    const categoria = await categoriaConNombre(tx, ctx, 'ingreso', normalizarNombre('Otros ingresos'));
    await proponerBorrador(tx, {
      herramienta: 'movimiento_registrar',
      args: { tipo: 'ingreso', montoCentimos: carga.montoCentimos, fecha: carga.fecha, categoriaId: categoria?.id, medioDePago: carga.medioDePago, descripcion: `Devolución del adelanto ${carga.codigo}`, origen: 'modulo', origenRef },
      resumen: `Registrar el ingreso de ${formatearSoles(carga.montoCentimos)} por la devolución del adelanto ${carga.codigo}`,
      origen: 'modulo',
      origenRef,
      propuestoPor: 'sistema',
    });
  },
};

export const registroAdelantoDevolucionAnulada: Consumidor = {
  nombre: 'registro_adelanto_devolucion_anulada',
  modulo: 'registro',
  evento: 'adelanto.devolucion_anulada',
  async manejar(e, ctx, tx) {
    const carga = EVENTOS['adelanto.devolucion_anulada'].parse(e.carga);
    await deshacerMovimiento(tx, ctx, { origenRef: `devolucion_adelanto:${carga.devolucionId}`, que: `la devolución del adelanto ${carga.codigo}`, clase: 'ingreso' });
  },
};

export const CONSUMIDORES_DE_PERSONAL: readonly Consumidor[] = [registroPagoPersonalPagado, registroPagoPersonalAnulado, registroAdelantoAnulado, registroAdelantoDevuelto, registroAdelantoDevolucionAnulada];
