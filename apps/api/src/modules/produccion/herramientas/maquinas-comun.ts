import { exito, rechazo, type MaquinaConHistorialDto, type MaquinaDeTallerDto, type MantenimientoDto, type Respuesta, type TipoDeMantenimiento } from '@capaz/shared';
import { hoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import type { DatosDeAuditoria } from '../../../core/herramientas/tipos.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { planDe } from '../domain/maquinas.js';
import { mantenimientosDe, verMaquina, type Mantenimiento, type Maquina } from '../repositories/maquinas.repository.js';

export const NO_EXISTE_MAQUINA = 'No existe esa máquina.';
export const NOMBRE_REPETIDO = 'Ya hay una máquina con ese nombre.';
export const ID_DE_MAQUINA = { nombre: 'id', queSeAnota: 'Identificador de la máquina (sale en la lista de máquinas).', ejemplo: '0192f0c4-7b1e-7000-8000-000000000090' };

/** Auditoría (R13): identificador y cifras. Nunca nombres ni notas. */
export const auditarMaquina = (_a: unknown, d: MaquinaDeTallerDto | null): DatosDeAuditoria => ({
  entidadTipo: 'maquina',
  entidadId: d?.id,
  ...(d && { resumen: { cadaDias: d.cadaDias, parada: d.paradaDesde !== null, archivada: d.archivadaEn !== null } }),
});

export const aMaquinaDto = (f: Maquina, hoy: string): MaquinaDeTallerDto => ({
  id: f.id,
  nombre: f.nombre,
  detalle: f.detalle,
  cadaDias: f.cadaDias,
  desdeEl: f.desdeEl,
  paradaDesde: f.paradaDesde,
  motivoParada: f.motivoParada,
  ultimoPreventivo: f.ultimoPreventivo,
  ...planDe(f, hoy),
  archivadaEn: f.archivadaEn?.toISOString() ?? null,
});

const aMantenimientoDto = (f: Mantenimiento): MantenimientoDto => ({
  id: f.id,
  fecha: f.fecha,
  tipo: f.tipo as TipoDeMantenimiento,
  queSeHizo: f.queSeHizo,
  costoCentimos: f.costoCentimos,
  quien: f.quien,
  anuladoEn: f.anuladoEn?.toISOString() ?? null,
});

export async function responderMaquina(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<Respuesta<MaquinaDeTallerDto>> {
  const f = await verMaquina(tx, ctx, id);
  if (!f) return rechazo('no_encontrado', NO_EXISTE_MAQUINA);
  return exito(aMaquinaDto(f, (await hoyDeLaEmpresa(tx)).dia));
}

export async function responderConHistorial(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<Respuesta<MaquinaConHistorialDto>> {
  const r = await responderMaquina(tx, ctx, id);
  if (!r.ok) return r;
  return exito({ maquina: r.datos, mantenimientos: (await mantenimientosDe(tx, ctx, id)).map(aMantenimientoDto) });
}
