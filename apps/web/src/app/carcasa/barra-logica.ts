import type { Yo } from '@capaz/shared';
import type { ItemDeMenu, MenuDeYo } from './menu.ts';

// Qué botones lleva la barra inferior del celular: «Inicio», tres según lo que hace la persona y «Más». El sistema solo
// distingue dueño, administrador y miembro, así que el puesto se deduce de los módulos a los que puede entrar.

/** Quien dirige el negocio aprueba, sigue los trabajos y mira el dinero. */
const DE_QUIEN_DIRIGE = ['bandeja', 'modulo-ordenes', 'modulo-registro'];
/** Quien anota dinero sin dirigir atiende el mostrador. */
const DE_MOSTRADOR = ['mostrador', 'modulo-ordenes', 'clientes'];
/** Quien no anota dinero y lleva el CRM o el Cotizador vende. */
const DE_VENTAS = ['modulo-ordenes', 'modulo-crm', 'clientes', 'modulo-cotizador'];
/** El resto trabaja en el taller; sin Producción, entra el Inventario. */
const DE_TALLER = ['modulo-ordenes', 'modulo-produccion', 'agenda', 'modulo-insumos'];
/** Para completar los tres cuando a alguien le falta alguno de los suyos. */
const DE_RELLENO = [
  'modulo-registro', 'modulo-ordenes', 'modulo-produccion', 'mostrador', 'agenda', 'modulo-crm', 'modulo-cotizador',
  'modulo-insumos', 'modulo-compras', 'modulo-personal', 'bandeja', 'clientes', 'productos',
];

const CENTRALES = 3;

function preferidos(items: ReadonlyMap<string, ItemDeMenu>, rol: string | undefined): string[] {
  if (rol === 'owner' || rol === 'admin') return DE_QUIEN_DIRIGE;
  // «Mostrador» solo está en el menú de quien puede anotar dinero.
  if (items.has('mostrador')) return DE_MOSTRADOR;
  return items.has('modulo-crm') || items.has('modulo-cotizador') ? DE_VENTAS : DE_TALLER;
}

export function destinosDeLaBarra(menu: MenuDeYo, yo: Pick<Yo, 'empresa'>): ItemDeMenu[] {
  const items = new Map([...menu.nucleo, ...menu.familias.flatMap((f) => f.items)].filter((i) => i.ruta !== null).map((i) => [i.clave, i]));
  const inicio = items.get('inicio');
  const delPuesto = preferidos(items, yo.empresa?.rol);
  const existentes = (claves: readonly string[]) => claves.map((c) => items.get(c)).filter((i) => i !== undefined);
  const relleno = existentes(DE_RELLENO.filter((c) => !delPuesto.includes(c)));
  // Lo del puesto no cambia de sitio aunque quede en solo consulta; como relleno, eso va al final.
  const ordenados = [...existentes(delPuesto), ...relleno.filter((i) => i.estado !== 'solo_lectura'), ...relleno.filter((i) => i.estado === 'solo_lectura')];
  return [...(inicio ? [inicio] : []), ...ordenados.slice(0, CENTRALES)];
}
