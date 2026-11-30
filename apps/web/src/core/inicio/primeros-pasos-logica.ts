import type { Yo } from '@capaz/shared';
import { puedeEscribirEn } from '../../shared/sesion/acceso.ts';
import { puede } from '../../shared/sesion/sesion.ts';

// «Primeros pasos» de una empresa que recién empieza: lo mínimo para que el resto del sistema tenga sentido. Lógica pura.

export type ClaveDePaso = 'empresa' | 'producto' | 'cliente' | 'pedido';
export type PrimerPaso = { clave: ClaveDePaso; titulo: string; texto: string; ruta: string; boton: string };

const PASOS: ReadonlyArray<PrimerPaso & { puede: (yo: Yo) => boolean }> = [
  { clave: 'empresa', titulo: 'Pon los datos de tu negocio', texto: 'Salen en tus cotizaciones y mensajes.', ruta: '/ajustes/empresa', boton: 'Escribirlos', puede: (yo) => puede(yo, 'empresa:configurar') },
  { clave: 'producto', titulo: 'Agrega algo que vendes', texto: 'Con su precio, para no escribirlo cada vez.', ruta: '/productos?nuevo=producto', boton: 'Agregar producto', puede: (yo) => puede(yo, 'productos:editar') },
  { clave: 'cliente', titulo: 'Agrega un cliente', texto: 'Su nombre y su teléfono bastan.', ruta: '/clientes?nuevo=cliente', boton: 'Agregar cliente', puede: (yo) => puede(yo, 'clientes:editar') },
  { clave: 'pedido', titulo: 'Anota tu primer pedido', texto: 'Desde ahí controlas la entrega y el cobro.', ruta: '/m/ordenes/nuevo', boton: 'Anotar pedido', puede: (yo) => puedeEscribirEn(yo, 'ordenes') },
];

/** Los pasos que esta persona puede dar, en orden. */
export const pasosDe = (yo: Yo): PrimerPaso[] => PASOS.filter((p) => p.puede(yo)).map(({ clave, titulo, texto, ruta, boton }) => ({ clave, titulo, texto, ruta, boton }));

/** Cuánto hay de cada cosa (solo hasta el tope que se pide: basta para saber si la empresa ya está en marcha). */
export type Conteos = Partial<Record<ClaveDePaso, number>>;

/** Con esta cantidad de contactos la empresa ya trabaja, aunque no use los pedidos ni el catálogo. */
export const CLIENTES_DE_UNA_EMPRESA_EN_MARCHA = 5;

/** Con un pedido anotado o con varios contactos ya no se está empezando. */
export const yaEstaEnMarcha = (c: Conteos): boolean => (c.pedido ?? 0) > 0 || (c.cliente ?? 0) >= CLIENTES_DE_UNA_EMPRESA_EN_MARCHA;

/**
 * Solo para quien recién empieza: a una empresa en marcha no se le enseña a empezar, use o no el catálogo. Mientras
 * falte saber algo no se muestra nada (sin parpadeos). `miraPedidos`: la persona ve Pedidos y hay que contarlos.
 */
export function mostrarPrimerosPasos(pasos: readonly PrimerPaso[], conteos: Conteos, miraPedidos: boolean): boolean {
  const porSaber: ClaveDePaso[] = [...pasos.map((p) => p.clave), 'cliente', ...(miraPedidos ? ['pedido' as const] : [])];
  if (pasos.length === 0 || porSaber.some((c) => conteos[c] === undefined)) return false;
  return !yaEstaEnMarcha(conteos) && pasos.some((p) => p.clave !== 'empresa' && !conteos[p.clave]);
}
