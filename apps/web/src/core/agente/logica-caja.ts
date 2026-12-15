import { MAXIMO_DE_MENSAJE_DEL_AGENTE, MAXIMO_DE_TEXTO_DE_CAPTURA } from '@capaz/shared';

// Reglas de teclado de la caja de mensaje. Aparte del componente para probarlas sin navegador.

type TeclaDeCaja = { key: string; shiftKey: boolean; isComposing?: boolean };

/**
 * Enter envía; Mayús+Enter salta de línea. Mientras el teclado compone texto (acentos, teclado de móvil)
 * el Enter es de la composición y no debe enviar.
 */
export function teclaDeEnvio(e: TeclaDeCaja): 'enviar' | 'salto' | null {
  if (e.key !== 'Enter' || e.isComposing === true) return null;
  return e.shiftKey ? 'salto' : 'enviar';
}

/** El botón de enviar solo vale con texto y sin una respuesta en curso. */
export const puedeEnviar = (valor: string, ocupado: boolean): boolean => !ocupado && valor.trim().length > 0;

/**
 * Cuánto cabe en la caja. Con el asistente activo lo escrito es un mensaje de chat y el servidor acepta hasta 4.000 caracteres (se puede pegar una
 * lista de productos o un pedido largo). Sin él se interpreta con las reglas de dictado, que miden hasta 500: un texto más largo no lo aceptaría.
 */
export const topeDeLaCaja = (asistenteActivo: boolean): number => (asistenteActivo ? MAXIMO_DE_MENSAJE_DEL_AGENTE : MAXIMO_DE_TEXTO_DE_CAPTURA);
