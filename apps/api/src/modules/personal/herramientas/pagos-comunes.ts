import { exito, rechazo, type AcuerdoDePagoDto, type ClaseDeConcepto, type ConceptoDePagoDto, type DescuentoPropuestoDto, type EstadoDePagoAlPersonal, type MedioDePagoAlPersonal, type PagoAlPersonalDto, type PeriodoDePago, type Respuesta, type TipoDeConcepto, type TipoDePagoAlPersonal } from '@capaz/shared';
import type { ContextoDeHerramienta, DatosDeAuditoria } from '../../../core/herramientas/tipos.js';
import { alcanceDe } from '../../../core/modulos/alcance.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { codigoDeAdelanto } from '../domain/adelanto.js';
import { codigoDePagoAlPersonal, saldoDeAdelanto, type DescuentoPropuesto } from '../domain/pago.js';
import type { Acuerdo } from '../repositories/acuerdos.repository.js';
import type { Adelanto } from '../repositories/adelantos.repository.js';
import { verPago, type Pago } from '../repositories/pagos.repository.js';
import { MODULO } from './comunes.js';
import { datosDeSaldo } from './mapeo.js';

// Lo que comparten las herramientas de pagos al personal: quién puede, cómo se muestra un pago y qué se audita.

export const NO_EXISTE_PAGO = 'No existe ese pago.';
export const SOLO_ADMINISTRACION = 'Los pagos y lo que gana cada persona solo los ven el dueño y los administradores.';

/**
 * Decisión del dueño (D1): además del permiso `personal:pagos`, solo dueño y administradores. Devuelve el mensaje del
 * rechazo o `null` si puede. Una sola función: si un día se abre a más gente, se cambia aquí. Toda herramienta que la
 * usa lleva además `soloAdministracion: true` en su definición: de esa marca depende que sus borradores no los vea nadie
 * más en la bandeja (`herramientas-de-personal.spec.ts` comprueba que no falte en ninguna).
 */
export function sinAccesoAPagos(ctx: ContextoDeHerramienta): string | null {
  if (ctx.rol !== 'owner' && ctx.rol !== 'admin') return SOLO_ADMINISTRACION;
  return alcanceDe(ctx, MODULO) === 'propios' ? 'Tu acceso es solo a tus propios registros.' : null;
}

export const aAcuerdoDto = (f: Acuerdo): AcuerdoDePagoDto => ({
  id: f.id,
  colaboradorId: f.colaboradorId,
  periodo: f.periodo as PeriodoDePago,
  montoCentimos: f.montoCentimos,
  medioHabitual: f.medioHabitual as MedioDePagoAlPersonal,
  porFaltaCentimos: f.porFaltaCentimos,
  vigenteDesde: f.vigenteDesde,
  vigente: f.cerradoEn === null,
  creadoEn: f.creadoEn.toISOString(),
});

const documentoDe = (f: Pago): string | null => (f.documentoNumero ? `${(f.documentoTipo ?? '').toUpperCase()} ${f.documentoNumero}`.trim() : null);

const aConceptoDto = (c: Pago['conceptos'][number]): ConceptoDePagoDto => ({
  tipo: c.tipo as TipoDeConcepto,
  clase: c.clase as ClaseDeConcepto,
  montoCentimos: c.montoCentimos,
  descripcion: c.descripcion,
  adelantoId: c.adelantoId,
  adelantoCodigo: c.adelanto ? codigoDeAdelanto(c.adelanto.anio, c.adelanto.numero) : null,
  adelantoSaldoCentimos: c.adelanto ? saldoDeAdelanto(datosDeSaldo(c.adelanto)) : null,
});

export const aPagoDto = (f: Pago): PagoAlPersonalDto => ({
  id: f.id,
  codigo: f.numero !== null && f.anio !== null ? codigoDePagoAlPersonal(f.anio, f.numero) : null,
  colaboradorId: f.colaboradorId,
  colaboradorNombre: f.colaboradorNombre,
  colaboradorDocumento: documentoDe(f),
  periodoDesde: f.periodoDesde,
  periodoHasta: f.periodoHasta,
  baseCentimos: f.baseCentimos,
  extrasCentimos: f.extrasCentimos,
  descuentosCentimos: f.descuentosCentimos,
  aPagarCentimos: f.aPagarCentimos,
  estado: f.estado as EstadoDePagoAlPersonal,
  pagadoEl: f.pagadoEl,
  medioDePago: f.medioDePago as MedioDePagoAlPersonal | null,
  numeroDeOperacion: f.numeroDeOperacion,
  pagadoPor: f.pagadoPor,
  pagadoEn: f.pagadoEn?.toISOString() ?? null,
  nota: f.nota,
  tipo: f.tipo as TipoDePagoAlPersonal,
  tieneComprobante: f.tieneComprobante,
  reemplazaA: f.reemplazaA,
  anuladoEn: f.anuladoEn?.toISOString() ?? null,
  anuladoPor: f.anuladoPor,
  motivoAnulacion: f.motivoAnulacion,
  creadoPor: f.creadoPor,
  creadoEn: f.creadoEn.toISOString(),
  conceptos: f.conceptos.map(aConceptoDto),
});

/** Un adelanto con saldo, tal como lo ve la pantalla de pagar. `montoCentimos` es lo propuesto para este pago. */
export const aDescuentoDto = (a: Adelanto, d: Pick<DescuentoPropuesto, 'montoCentimos' | 'saldoCentimos'>): DescuentoPropuestoDto => ({
  adelantoId: a.id,
  codigo: codigoDeAdelanto(a.anio, a.numero),
  fecha: a.fecha,
  saldoCentimos: d.saldoCentimos,
  cuotaCentimos: a.cuotaCentimos,
  montoCentimos: d.montoCentimos,
  pausado: a.pausado,
});

/** Auditoría: solo el pago, su código y su estado. Nunca montos (lo pagado es el sueldo) ni nombres. */
export const auditarPago = (_a: unknown, d: PagoAlPersonalDto | null): DatosDeAuditoria => ({
  entidadTipo: 'pago_al_personal',
  entidadId: d?.id,
  ...(d && { resumen: { codigo: d.codigo, estado: d.estado } }),
});

export async function responderPago(tx: Transaccion, ctx: ContextoDeHerramienta, id: string): Promise<Respuesta<PagoAlPersonalDto>> {
  const fila = await verPago(tx, ctx, id);
  return fila ? exito(aPagoDto(fila)) : rechazo('no_encontrado', NO_EXISTE_PAGO);
}
