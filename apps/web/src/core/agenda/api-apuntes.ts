import type { ApunteDto, EntradaDe } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { llamar } from '../../shared/api/herramientas.ts';

// El tablero de trabajo habla con el servidor solo por herramientas (`apunte_*`), tipadas por `@capaz/shared`.

export type FiltroDeApuntes = Omit<EntradaDe<'apuntes_listar'>, 'cursor' | 'limite'>;
export type ApuntesCargados = { items: ApunteDto[]; hoy: string; hayMas: boolean };

const PAGINAS_COMO_MAXIMO = 5;

/** Los apuntes del filtro (hasta 500); `hayMas` avisa si quedaron fuera. `hoy` es el día de la empresa según el servidor. */
export async function cargarApuntes(filtro: FiltroDeApuntes): Promise<ApuntesCargados> {
  const items: ApunteDto[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < PAGINAS_COMO_MAXIMO; i++) {
    const pagina = datosOError(await llamar('apuntes_listar', { ...filtro, limite: 100, ...(cursor && { cursor }) }));
    items.push(...pagina.items);
    if (!pagina.siguiente) return { items, hoy: pagina.hoy, hayMas: false };
    cursor = pagina.siguiente;
  }
  return { items, hoy: items.length > 0 ? await cargarHoy() : '', hayMas: true };
}

/** El día de hoy en la zona de la empresa, el que dice el servidor (no el reloj del navegador). */
export async function cargarHoy(): Promise<string> {
  return datosOError(await llamar('apuntes_listar', { sinFecha: true, hechos: 'no', limite: 1 })).hoy;
}

export const crearApunteNuevo = (args: EntradaDe<'apunte_crear'>) => llamar('apunte_crear', args);
export const editarApunteGuardado = (args: EntradaDe<'apunte_editar'>) => llamar('apunte_editar', args);
export const moverApunteDeSitio = (args: EntradaDe<'apunte_mover'>) => llamar('apunte_mover', args);
export const marcarApunte = (id: string, hecho: boolean) => llamar('apunte_hecho', { id, hecho });
export const archivarApunteGuardado = (id: string) => llamar('apunte_archivar', { id });
export const pasarApuntesAManana = (soloMios: boolean) => llamar('apuntes_pasar_a_manana', { soloMios });
export const verHistorialDeApunte = (id: string) => llamar('apunte_historial', { id });
