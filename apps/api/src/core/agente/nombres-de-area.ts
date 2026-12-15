import type { NombresDeArea } from './tipos-del-turno.js';

// Un área (módulo) tiene un código para el sistema («registro») y un nombre para la persona («Dinero», del menú «Finanzas»). La
// persona habla con el nombre; las herramientas del asistente piden el código. Aquí se unen, con los nombres que salen de los manifiestos.

/** Sin tildes, mayúsculas ni signos: «Producción» y «produccion» son la misma palabra. */
export const normalizarNombre = (t: string): string => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export type Resolucion = { codigo: string } | { varias: string[] } | null;

/**
 * A qué área se refiere el texto. La persona dice «dinero» o «finanzas» y el código es «registro»: el código exacto manda, después el
 * código sin tildes, el nombre del menú y, por último, la familia (que solo vale si nombra UNA área disponible).
 */
export function resolverArea(texto: string, codigos: readonly string[], nombres: NombresDeArea | undefined): Resolucion {
  if (codigos.includes(texto)) return { codigo: texto };
  const buscado = normalizarNombre(texto);
  if (buscado === '') return null;
  const coinciden = (valor: (codigo: string) => string | null | undefined) => codigos.filter((c) => normalizarNombre(valor(c) ?? '') === buscado);
  for (const grupo of [coinciden((c) => c), coinciden((c) => nombres?.[c]?.nombre)]) if (grupo.length === 1) return { codigo: grupo[0]! };
  const familia = coinciden((c) => nombres?.[c]?.familia);
  if (familia.length === 1) return { codigo: familia[0]! };
  return familia.length > 1 ? { varias: familia } : null;
}

/** «Dinero («registro»)»: el nombre que ve la persona y el código con que se pide el mapa; sin nombre distinto, solo el código. */
export function etiquetaDeArea(codigo: string, nombres: NombresDeArea | undefined): string {
  const nombre = nombres?.[codigo]?.nombre;
  return nombre && normalizarNombre(nombre) !== normalizarNombre(codigo) ? `${nombre} («${codigo}»)` : `«${codigo}»`;
}
