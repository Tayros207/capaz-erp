// Pedirle algo al asistente desde fuera de su panel (el Inicio, la paleta). Va en el paquete principal: mínimo.
// La frase se guarda hasta que el panel (que se descarga al primer uso) la recoge.

const EVENTO = 'capaz:pedir-al-asistente';
let pendiente: string | null = null;

/** Abre el asistente y, si viene una frase, se la envía. Solo se llama con un gesto de la persona (Enter o un botón). */
export function pedirAlAsistente(frase = ''): void {
  pendiente = frase.trim() || null;
  window.dispatchEvent(new Event(EVENTO));
}

/** La frase pendiente, una sola vez. */
export function tomarPedido(): string | null {
  const frase = pendiente;
  pendiente = null;
  return frase;
}

export const hayPedido = (): boolean => pendiente !== null;

export function alPedirAlAsistente(hacer: () => void): () => void {
  window.addEventListener(EVENTO, hacer);
  return () => window.removeEventListener(EVENTO, hacer);
}
