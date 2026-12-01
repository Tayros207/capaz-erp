import { useState, type DragEvent } from 'react';

export type Arrastre<T> = {
  puedeArrastrar: (fila: T) => boolean;
  puedeSoltar: (fila: T, columnaId: string) => boolean;
  alSoltar: (fila: T, columnaId: string) => void;
};

/**
 * Arrastrar tarjetas entre columnas con ratón, sin librerías. Es un atajo: lo mismo se hace desde el menú de cada tarjeta,
 * que es el camino con teclado y en el celular.
 */
export function useArrastre<T>(arrastre: Arrastre<T> | undefined) {
  const [llevando, setLlevando] = useState<T | null>(null);
  const [encima, setEncima] = useState<string | null>(null);
  const soltar = () => { setLlevando(null); setEncima(null); };
  const admite = (columnaId: string) => llevando !== null && !!arrastre?.puedeSoltar(llevando, columnaId);
  return {
    llevando,
    encima,
    admite,
    deTarjeta: (fila: T) =>
      arrastre?.puedeArrastrar(fila)
        ? { draggable: true, onDragStart: (e: DragEvent) => { e.dataTransfer.setData('text/plain', ''); e.dataTransfer.effectAllowed = 'move'; setLlevando(fila); }, onDragEnd: soltar }
        : {},
    deColumna: (columnaId: string) => ({
      onDragOver: (e: DragEvent) => { if (!admite(columnaId)) return; e.preventDefault(); setEncima(columnaId); },
      onDrop: (e: DragEvent) => { e.preventDefault(); if (llevando !== null && admite(columnaId)) arrastre!.alSoltar(llevando, columnaId); soltar(); },
    }),
  };
}
