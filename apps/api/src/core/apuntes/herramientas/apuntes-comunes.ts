import { exito, rechazo, type ApunteDto, type Respuesta } from '@capaz/shared';
import { hoyDeLaEmpresa } from '../../empresas/hoy.js';
import type { DatosDeAuditoria } from '../../herramientas/tipos.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { verApunte } from '../repositories/apuntes.repository.js';
import { aApunteDto } from './apuntes-mapeo.js';

// Lo que comparten las herramientas de apuntes.

export const MODULO = 'core';
export const NO_EXISTE = 'No existe ese apunte.';
export const ESTA_ARCHIVADO = 'Ese apunte está archivado: ya no se cambia.';
export const ID_DE_EJEMPLO = '0192f0c4-7b1e-7000-8000-000000000020';

/** Auditoría (R13): solo identificadores. Nunca el título ni el detalle, que son texto libre de las personas. */
export const auditarApunte = (_args: unknown, d: ApunteDto | null): DatosDeAuditoria => ({ entidadTipo: 'apunte', entidadId: d?.id });

/** El apunte como lo devuelve toda herramienta que lo cambia. */
export async function responderApunte(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<Respuesta<ApunteDto>> {
  const apunte = await verApunte(tx, ctx, id);
  if (!apunte) return rechazo('no_encontrado', NO_EXISTE);
  return exito(aApunteDto(apunte, (await hoyDeLaEmpresa(tx)).dia));
}
