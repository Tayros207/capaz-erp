// Orden de los apuntes dentro de un día. Cada uno guarda un número (`posicion`); uno que va entre dos vecinos toma el punto medio
// y los demás no se tocan. Si de tanto partir ya no cabe un número entre las dos vecinas, se vuelven a numerar los de ese día.

/** Separación con que se numera un día entero (al renumerar) y con que se agrega un apunte al final o al principio. */
export const PASO_DE_POSICION = 1024;

/**
 * La posición de un apunte que queda entre `previa` y `siguiente` (la de arriba y la de abajo; `null` = no hay de ese lado).
 * Devuelve `null` si no hay lugar: las dos vecinas están desordenadas, son iguales o ya no cabe un número entre ellas.
 */
export function posicionEntre(previa: number | null, siguiente: number | null): number | null {
  if (previa === null && siguiente === null) return PASO_DE_POSICION;
  if (previa === null) return siguiente! - PASO_DE_POSICION;
  if (siguiente === null) return previa + PASO_DE_POSICION;
  if (!(previa < siguiente)) return null;
  const medio = previa + (siguiente - previa) / 2;
  return medio > previa && medio < siguiente ? medio : null;
}

/** Posiciones nuevas de una columna de `cantidad` apuntes, ya en su orden: 1024, 2048, 3072… */
export const posicionesNumeradas = (cantidad: number): number[] => Array.from({ length: cantidad }, (_, i) => (i + 1) * PASO_DE_POSICION);
