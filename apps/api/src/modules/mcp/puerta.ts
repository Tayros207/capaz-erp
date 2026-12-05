import { rechazo, type Respuesta } from '@capaz/shared';
import { buscarConexion } from '../../core/conectores/repositorio.js';
import type { ContextoDeHerramienta } from '../../core/herramientas/tipos.js';
import type { Transaccion } from '../../infra/database/con-empresa.js';
import type { ServicioMcp } from './servicio.js';

// Lo que cada herramienta del módulo comprueba además de lo que ya mira el ejecutor (módulo y permiso): por qué canal
// llega, si hace falta ser administrador y, para lo que sale a un servicio externo, los interruptores.

export const CODIGO_DEL_MODULO = 'mcp';
export type Rechazo = Extract<Respuesta<never>, { ok: false; error: unknown }>;

export type Exigencias = {
  /** Solo una persona en pantalla. `confirmacion`: es el paso que aprueba una escritura. */
  pantalla?: boolean | 'confirmacion';
  /** Propietario o administrador de la empresa con `mcp:administrar`. */
  administra?: boolean;
  /** Sale a un servicio externo: interruptor global, módulo vigente, interruptor de la empresa y clave de cifrado. */
  sale?: boolean;
};

/**
 * Administrar exige las dos cosas: el permiso y el rol. El permiso solo no basta porque un miembro con nivel
 * «completo» en el módulo (necesario para escribir en sus servicios) lo recibe también.
 */
export const administraMcp = (ctx: ContextoDeHerramienta): boolean => ctx.permisos.includes('mcp:administrar') && (ctx.rol === 'owner' || ctx.rol === 'admin');

function porCanal(ctx: ContextoDeHerramienta, pantalla: Exigencias['pantalla']): Rechazo | null {
  if (pantalla === 'confirmacion' && ctx.canal !== 'ui') return rechazo('confirmacion_solo_ui', 'Un cambio en un servicio externo solo lo aprueba una persona desde la pantalla.') as Rechazo;
  // Ni procesos sin persona (reglas, relevo) ni otras conexiones: las cuentas son de cada quien.
  if (ctx.canal !== 'ui' && ctx.canal !== 'agente') return rechazo('sin_permiso', 'Los servicios externos solo los usa una persona: desde la pantalla o pidiéndoselo al asistente.') as Rechazo;
  if (pantalla && ctx.canal !== 'ui') return rechazo('sin_permiso', 'Esto solo lo hace una persona desde la pantalla.') as Rechazo;
  return null;
}

async function paraSalir(s: ServicioMcp, ctx: ContextoDeHerramienta, tx: Transaccion): Promise<Rechazo | null> {
  if (!s.encendido) return rechazo('apagado', 'Las conexiones con servicios externos están apagadas en este servidor.') as Rechazo;
  const motivo = ctx.modulos.find((m) => m.codigo === CODIGO_DEL_MODULO)?.motivo;
  if (motivo !== 'activo' && motivo !== 'prueba') return rechazo('modulo_solo_lectura', 'El módulo de servicios externos no está vigente en tu empresa.') as Rechazo;
  const interruptor = await buscarConexion(tx, CODIGO_DEL_MODULO);
  if (interruptor?.estado === 'desactivada') return rechazo('modulo_no_disponible', 'Tu empresa apagó las conexiones con servicios externos.') as Rechazo;
  if (!s.cifrador) return rechazo('sin_conexion', 'El servidor no tiene configurada la clave de cifrado de conexiones.') as Rechazo;
  return null;
}

/** `null` si puede seguir; si no, el rechazo. */
export async function puerta(s: ServicioMcp, ctx: ContextoDeHerramienta, tx: Transaccion, e: Exigencias): Promise<Rechazo | null> {
  const canal = porCanal(ctx, e.pantalla);
  if (canal) return canal;
  if (e.administra && !administraMcp(ctx)) return rechazo('sin_permiso', 'Solo el propietario o un administrador de la empresa puede hacer esto.') as Rechazo;
  return e.sale ? paraSalir(s, ctx, tx) : null;
}
