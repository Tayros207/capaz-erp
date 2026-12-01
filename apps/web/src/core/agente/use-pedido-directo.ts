import { useEffect, useEffectEvent, useState } from 'react';
import { alPedirAlAsistente, tomarPedido } from './pedido-directo.ts';

/** El panel recoge lo que le pidieron desde fuera, en cuanto sabe si hay modelo y no está ocupado. */
export function usePedidoDirecto(listo: boolean, atender: (frase: string) => void): void {
  const [vez, setVez] = useState(0);
  const atenderlo = useEffectEvent(atender);
  useEffect(() => alPedirAlAsistente(() => setVez((v) => v + 1)), []);
  useEffect(() => {
    if (!listo) return;
    const frase = tomarPedido();
    if (frase) atenderlo(frase);
  }, [listo, vez]);
}
