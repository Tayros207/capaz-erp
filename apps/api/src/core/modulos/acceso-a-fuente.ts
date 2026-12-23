import type { LecturaDeCompras } from '@capaz/shared';
import type { ContextoDeHerramienta } from '../herramientas/tipos.js';
import { alcanceDe } from './alcance.js';

/**
 * ¿Quien pregunta puede leer lo que otro módulo ofrece por el núcleo? Con sus mismos permisos: nadie lo recibe por otra puerta.
 * `exigeTodos`: con acceso solo a lo propio, un total saldría corto sin que se note; entonces cuenta como «sin acceso».
 */
export function accesoALaFuente(ctx: ContextoDeHerramienta, fuente: { modulo: string; permiso: string } | null, exigeTodos = false): LecturaDeCompras {
  const acceso = fuente ? ctx.modulos.find((m) => m.codigo === fuente.modulo) : undefined;
  if (!fuente || !acceso || acceso.motivo === 'no_contratado') return 'sin_modulo';
  if (!acceso.puedeEntrar || !ctx.permisos.includes(fuente.permiso)) return 'sin_acceso';
  return exigeTodos && alcanceDe(ctx, fuente.modulo) === 'propios' ? 'sin_acceso' : 'incluidas';
}
