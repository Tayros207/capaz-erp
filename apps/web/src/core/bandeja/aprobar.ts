import type { SalidaDe } from '@capaz/shared';
import type { ResultadoConfirmado } from '../../shared/api/llamador/confirmacion.ts';
import { aprobarCambio } from '../externo/aprobar-cambio.ts';
import { esCambioExterno, mensajeAlAprobarCambio } from '../externo/logica-cambio.ts';
import { aprobarBorrador } from './api.ts';
import { mensajeDeRechazoAlAprobar, titularDeHerramienta } from './logica.ts';

export type Aprobacion = {
  respuesta: ResultadoConfirmado<SalidaDe<'borrador_aprobar'>>;
  /** Cómo contar un rechazo de esta aprobación. */
  mensajeDeFallo: (codigo: string, mensaje: string) => string;
};

/** Aprueba una propuesta por el camino que le toca: un cambio en una plataforma ajena se revisa tal cual se enviará. */
export async function aprobarPropuesta(b: { id: string; herramienta: string; resumen: string }): Promise<Aprobacion> {
  if (!esCambioExterno(b.herramienta)) {
    return { respuesta: await aprobarBorrador(b.id, b.resumen || titularDeHerramienta(b.herramienta)), mensajeDeFallo: mensajeDeRechazoAlAprobar };
  }
  const { respuesta, confirmado } = await aprobarCambio(b.id);
  return { respuesta, mensajeDeFallo: (codigo, mensaje) => mensajeAlAprobarCambio(codigo, mensaje, confirmado) };
}
