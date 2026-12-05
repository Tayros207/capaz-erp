import { useCallback, useState } from 'react';
import type { EventoDelAgente, MensajeDelAgente } from '@capaz/shared';
import { frenoDeLosMensajes, unirFreno, type Freno } from './logica-freno.ts';

/** El estado del freno de la conversación en pantalla: lo cuentan el evento en vivo y la conversación guardada. */
export function useFreno() {
  const [freno, setFreno] = useState<Freno>(null);
  const alEvento = useCallback((e: EventoDelAgente) => {
    if (e.type === 'freno') setFreno((f) => unirFreno(f, e.fuentes));
  }, []);
  const alLeer = useCallback((mensajes: readonly MensajeDelAgente[]) => {
    const leido = frenoDeLosMensajes(mensajes);
    if (leido) setFreno((f) => unirFreno(f, leido.fuentes));
  }, []);
  const soltar = useCallback(() => setFreno(null), []);
  return { freno, alEvento, alLeer, soltar };
}
