import { ErrorMcp } from './errores.js';

// Tope de tiempo TOTAL y cancelación para una operación con varias peticiones (conectar y llamar, o el baile OAuth).
// Al vencer se aborta la señal que recibe `fn` (que la pasa a cada petición) y la promesa se rechaza en ese momento,
// aunque `fn` no haya terminado. Ojo: corta las ESPERAS (red, temporizadores), no un cálculo que ocupe la CPU sin
// soltarla; por eso las expresiones y los esquemas ajenos se acotan donde se evalúan.

export type Tope = { tiempoMs: number; senal?: AbortSignal };

export async function conTope<T>(o: Tope, fn: (senal: AbortSignal) => Promise<T>): Promise<T> {
  if (o.senal?.aborted) throw new ErrorMcp('cancelada');
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(new ErrorMcp('tiempo_agotado')), o.tiempoMs);
  const alCancelar = () => control.abort(new ErrorMcp('cancelada'));
  o.senal?.addEventListener('abort', alCancelar, { once: true });
  const abortada = new Promise<never>((_, rechazar) => control.signal.addEventListener('abort', () => rechazar(control.signal.reason as Error), { once: true }));
  const trabajo = fn(control.signal);
  trabajo.catch(() => {});
  try {
    return await Promise.race([trabajo, abortada]);
  } catch (error) {
    // Si se venció o se canceló, ese es el motivo, aunque el trabajo haya fallado antes con otro error por el corte.
    throw control.signal.aborted ? (control.signal.reason as Error) : error;
  } finally {
    clearTimeout(reloj);
    o.senal?.removeEventListener('abort', alCancelar);
  }
}

/** Une señales: la que se aborte primero aborta la unión. */
export const unirSenales = (...senales: (AbortSignal | null | undefined)[]): AbortSignal | undefined => {
  const presentes = senales.filter((s): s is AbortSignal => !!s);
  return presentes.length === 0 ? undefined : presentes.length === 1 ? presentes[0] : AbortSignal.any(presentes);
};
