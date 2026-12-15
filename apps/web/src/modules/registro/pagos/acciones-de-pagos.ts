import type { Aviso, Respuesta } from '@capaz/shared';
import { notificar } from '../../../shared/ui/notificar.ts';
import { refrescarRegistro } from '../acciones.ts';
import { mensajeDeRechazo } from '../logica.ts';

// Cómo cierra una acción de pagos: si salió bien refresca las consultas y entrega los datos; si el servidor la rechazó muestra su
// mensaje; si la persona desistió de la confirmación, no hace nada.

type Resultado<S> = Respuesta<S> | { cancelada: true };

export type Hecho<S> = { datos: S; avisos: Aviso[] };

/** Los datos de la acción aplicada, o nulo si se rechazó o se canceló. El rechazo se avisa con el mensaje del servidor. */
export async function aplicarAccion<S>(llamada: Resultado<S> | Promise<Resultado<S>>): Promise<Hecho<S> | null> {
  const r = await llamada;
  if ('cancelada' in r) return null;
  if (r.ok && 'datos' in r) {
    await refrescarRegistro();
    return { datos: r.datos, avisos: r.avisos };
  }
  if ('error' in r) notificar(mensajeDeRechazo(r.error.codigo, r.error.mensaje), 'error');
  return null;
}

/** Los avisos comerciales que trae una respuesta correcta (p. ej. «supera el máximo por pago») se muestran como aviso, no como error. */
export function mostrarAvisos(avisos: readonly Aviso[]): void {
  for (const a of avisos) if (a.nivel === 'comercial') notificar(a.mensaje, 'aviso');
}
