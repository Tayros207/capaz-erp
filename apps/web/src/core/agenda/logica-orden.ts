import type { ApunteDto } from '@capaz/shared';

// Orden de los apuntes dentro de un día: con qué vecinas se llama a `apunte_mover` y cómo se pinta el movimiento antes de que el
// servidor conteste. El servidor decide la posición real (punto medio entre vecinas; renumera si ya no cabe).

export type Vecinas = { despuesDeId?: string; antesDeId?: string };
export type Movimiento = { dia?: string | null } & Vecinas;

const mismoEstado = (a: ApunteDto, hecho: boolean): boolean => a.hecho === hecho;
const enOrden = (a: ApunteDto, b: ApunteDto): number => a.posicion - b.posicion || a.id.localeCompare(b.id);

/** Los apuntes de un día en el orden en que se ven: pendientes y, después, hechos. `null` = sin fecha. */
export const apuntesDelDia = (apuntes: readonly ApunteDto[], dia: string | null): ApunteDto[] =>
  apuntes.filter((a) => a.dia === dia).sort((a, b) => Number(a.hecho) - Number(b.hecho) || enOrden(a, b));

/**
 * Las vecinas al subir o bajar un apunte un lugar entre los de su día y su mismo estado (hechos con hechos): `antesDeId` al subir
 * (queda justo antes de la de arriba) y `despuesDeId` al bajar. `null` si ya está en el extremo.
 */
export function vecinasAlMoverUno(delDia: readonly ApunteDto[], id: string, sentido: 'subir' | 'bajar'): Vecinas | null {
  const yo = delDia.find((a) => a.id === id);
  if (!yo) return null;
  const grupo = delDia.filter((a) => mismoEstado(a, yo.hecho));
  const i = grupo.findIndex((a) => a.id === id);
  const otra = grupo[sentido === 'subir' ? i - 1 : i + 1];
  if (!otra) return null;
  return sentido === 'subir' ? { antesDeId: otra.id } : { despuesDeId: otra.id };
}

/** Al soltar un apunte sobre otro: va justo antes de él. Soltarlo sobre sí mismo no hace nada (`null`). */
export const vecinasAlSoltarSobre = (id: string, destinoId: string): Vecinas | null => (id === destinoId ? null : { antesDeId: destinoId });

/** Punto medio entre dos posiciones; con una sola, un paso más allá; sin ninguna, 0. */
export function posicionEntre(antes: number | null, despues: number | null): number {
  if (antes !== null && despues !== null) return (antes + despues) / 2;
  if (antes !== null) return antes + 1;
  if (despues !== null) return despues - 1;
  return 0;
}

/** El día y la posición con que se pinta un apunte movido (una estimación: el servidor tiene la última palabra). */
export function aplicarMovimiento(apuntes: readonly ApunteDto[], id: string, m: Movimiento): ApunteDto[] {
  const mov = apuntes.find((a) => a.id === id);
  if (!mov) return [...apuntes];
  const dia = m.dia === undefined ? mov.dia : m.dia;
  const resto = apuntesDelDia(apuntes.filter((a) => a.id !== id), dia).filter((a) => mismoEstado(a, mov.hecho));
  const pos = (x: ApunteDto | undefined) => (x ? x.posicion : null);
  let posicion: number;
  if (m.antesDeId) {
    const i = resto.findIndex((a) => a.id === m.antesDeId);
    posicion = i < 0 ? posicionEntre(pos(resto.at(-1)), null) : posicionEntre(pos(resto[i - 1]), pos(resto[i]));
  } else if (m.despuesDeId) {
    const i = resto.findIndex((a) => a.id === m.despuesDeId);
    posicion = i < 0 ? posicionEntre(pos(resto.at(-1)), null) : posicionEntre(pos(resto[i]), pos(resto[i + 1]));
  } else posicion = posicionEntre(pos(resto.at(-1)), null);
  return apuntes.map((a) => (a.id === id ? { ...a, dia, atrasado: false, posicion } : a));
}
