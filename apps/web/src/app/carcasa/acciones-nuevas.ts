import type { Yo } from '@capaz/shared';
import { puedeEscribirEn } from '../../shared/sesion/acceso.ts';
import { puede } from '../../shared/sesion/sesion.ts';

// «¿Qué quieres hacer?»: las tareas de cada día dichas como las diría quien las hace. Las usan el Inicio y el botón «Nuevo».
// Solo se ofrece lo que la persona puede hacer. `?nuevo=` abre el formulario al llegar a la pantalla.

export type AccionNueva = { clave: string; nombre: string; ayuda: string; ruta: string; icono: string; acento: string };

type Definicion = AccionNueva & { puede: (yo: Yo) => boolean };

const escribe = (modulo: string) => (yo: Yo) => puedeEscribirEn(yo, modulo);

const TODAS: readonly Definicion[] = [
  { clave: 'mostrador', nombre: 'Vender en mostrador', ayuda: 'Alguien está comprando ahora', ruta: '/mostrador', icono: 'mostrador', acento: 'esmeralda', puede: escribe('registro') },
  { clave: 'ingreso', nombre: 'Anotar un ingreso', ayuda: 'Me pagaron o vendí algo', ruta: '/m/registro/movimientos?nuevo=ingreso', icono: 'ingreso', acento: 'esmeralda', puede: escribe('registro') },
  { clave: 'egreso', nombre: 'Anotar un gasto', ayuda: 'Pagué o compré algo', ruta: '/m/registro/movimientos?nuevo=egreso', icono: 'egreso', acento: 'rosa', puede: escribe('registro') },
  { clave: 'pedido', nombre: 'Nuevo pedido', ayuda: 'Un cliente me encargó un trabajo', ruta: '/m/ordenes/nuevo', icono: 'ordenes', acento: 'cian', puede: escribe('ordenes') },
  { clave: 'cotizacion', nombre: 'Cotizar', ayuda: 'Me preguntaron cuánto cuesta', ruta: '/m/cotizador', icono: 'cotizador', acento: 'ambar', puede: escribe('cotizador') },
  { clave: 'cobrar', nombre: 'Ver quién me debe', ayuda: 'Cobrar o anotar un abono', ruta: '/m/registro/por-cobrar', icono: 'finanzas', acento: 'esmeralda', puede: escribe('registro') },
  { clave: 'cliente', nombre: 'Nuevo cliente', ayuda: 'Guardar sus datos y su teléfono', ruta: '/clientes?nuevo=cliente', icono: 'clientes', acento: 'cian', puede: (yo) => puede(yo, 'clientes:editar') },
  { clave: 'producto', nombre: 'Nuevo producto', ayuda: 'Algo que vendo, con su precio', ruta: '/productos?nuevo=producto', icono: 'productos', acento: 'rosa', puede: (yo) => puede(yo, 'productos:editar') },
  { clave: 'dictar', nombre: 'Dictar', ayuda: 'Cuéntalo con tu voz o escribiendo', ruta: '/dictar', icono: 'dictar', acento: 'gris', puede: escribe('registro') },
];

export function accionesNuevas(yo: Yo): AccionNueva[] {
  return TODAS.filter((a) => a.puede(yo)).map(({ clave, nombre, ayuda, ruta, icono, acento }) => ({ clave, nombre, ayuda, ruta, icono, acento }));
}
