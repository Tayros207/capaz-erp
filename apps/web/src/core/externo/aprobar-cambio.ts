import { ejecutarConConfirmacion } from '../../shared/api/llamador/confirmacion.ts';
import { confirmar } from '../../shared/ui/confirmar.ts';
import { llamarUnaVez } from './llamar-una-vez.ts';
import type { Respuesta, SalidaDe } from '@capaz/shared';

export type AprobacionDeCambio = {
  respuesta: Respuesta<SalidaDe<'borrador_aprobar'>> | { cancelada: true };
  /** La persona ya había dicho «sí» cuando llegó la respuesta: si falló, puede que el cambio esté hecho. */
  confirmado: boolean;
};

/**
 * Aprueba un cambio en una plataforma ajena: el servidor redacta exactamente lo que se va a enviar, la persona lo ve tal
 * cual y confirma. La confirmación viaja DENTRO de los argumentos de `borrador_aprobar`, que la pasa a la herramienta.
 */
export async function aprobarCambio(id: string): Promise<AprobacionDeCambio> {
  let confirmado = false;
  const respuesta = await ejecutarConConfirmacion(
    (confirmacion) => llamarUnaVez('borrador_aprobar', confirmacion ? { id, confirmacion } : { id }),
    async (resumen, vencio) => {
      confirmado = await confirmar('Revisa lo que se va a enviar', vencio ? `La confirmación anterior venció.\n\n${resumen}` : resumen, { textoConfirmar: 'Sí, enviar', peligroso: true, formato: 'tecnico' });
      return confirmado;
    },
  );
  return { respuesta: respuesta as AprobacionDeCambio['respuesta'], confirmado };
}
