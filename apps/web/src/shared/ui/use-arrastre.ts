import { useState, type DragEvent } from 'react';

export type Arrastre<T> = {
  puedeArrastrar: (fila: T) => boolean;
  puedeSoltar: (fila: T, columnaId: string) => boolean;
  alSoltar: (fila: T, columnaId: string) => void;
  /**
   * Opcional: soltar sobre otra tarjeta de una columna que admite la suelta. Sirve para elegir el lugar dentro de la columna;
   * quien lo usa decide qué hacer con la tarjeta de destino (p. ej. ponerla justo antes). Sin él, se suelta al final de la columna.
   */
  alSoltarSobre?: (fila: T, columnaId: string, destino: T) => void;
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
  const alIniciar = (fila: T) => (e: DragEvent) => { e.dataTransfer.setData('text/plain', ''); e.dataTransfer.effectAllowed = 'move'; setLlevando(fila); };
  return {
    llevando,
    encima,
    admite,
    deTarjeta: (fila: T, columnaId: string) => ({
      ...(arrastre?.puedeArrastrar(fila) ? { draggable: true, onDragStart: alIniciar(fila), onDragEnd: soltar } : {}),
      // Soltar sobre una tarjeta (si quien usa el tablero lo pide) elige el lugar; el evento no sube a la columna.
      ...(arrastre?.alSoltarSobre
        ? {
            onDragOver: (e: DragEvent) => { if (!admite(columnaId)) return; e.preventDefault(); e.stopPropagation(); setEncima(columnaId); },
            onDrop: (e: DragEvent) => { if (llevando === null || !admite(columnaId)) return; e.preventDefault(); e.stopPropagation(); arrastre.alSoltarSobre?.(llevando, columnaId, fila); soltar(); },
          }
        : {}),
    }),
    deColumna: (columnaId: string) => ({
      onDragOver: (e: DragEvent) => { if (!admite(columnaId)) return; e.preventDefault(); setEncima(columnaId); },
      onDrop: (e: DragEvent) => { e.preventDefault(); if (llevando !== null && admite(columnaId)) arrastre!.alSoltar(llevando, columnaId); soltar(); },
    }),
  };
}
