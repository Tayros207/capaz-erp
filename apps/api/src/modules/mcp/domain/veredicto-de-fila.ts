import type { OperacionDeCatalogo, PoliticaDeNuevas, ServidorDeCatalogo } from './catalogo.js';
import { clasificarOperacion, hashDeOperacion, type DefinicionDeOperacion, type OperacionFijada, type Veredicto } from './clasificacion.js';

// El veredicto de una operación FIJADA, recalculado cada vez que se usa o se muestra: lo guardado en `clasificacion` y
// `estado` no se cree solo, y la definición guardada solo vale si es la que dice su huella (auditoría B1).

export type FilaFijada = OperacionFijada & { definicion: unknown; cambiada: boolean };

export type ReglasDelServidor = { catalogo: ServidorDeCatalogo | null; operacionesNuevas: PoliticaDeNuevas };

export const entradaDeCatalogo = (c: ServidorDeCatalogo | null, nombre: string): OperacionDeCatalogo | undefined =>
  c && Object.hasOwn(c.operaciones, nombre) ? c.operaciones[nombre] : undefined;

/** La definición guardada, si de verdad es la de esa operación y esa huella; si no, `null`. */
export function definicionIntegra(f: Pick<FilaFijada, 'nombre' | 'hashEsquema' | 'definicion'>): DefinicionDeOperacion | null {
  const d = f.definicion as Partial<DefinicionDeOperacion> | null;
  if (d === null || typeof d !== 'object' || Array.isArray(d)) return null;
  if (d.name !== f.nombre || d.inputSchema === null || typeof d.inputSchema !== 'object') return null;
  return hashDeOperacion(d as DefinicionDeOperacion) === f.hashEsquema ? (d as DefinicionDeOperacion) : null;
}

/** Clasificación de la definición guardada sin mirar la marca de «cambió»: es sobre lo que un administrador revisa. */
export const clasificarFila = (d: DefinicionDeOperacion, f: FilaFijada, r: ReglasDelServidor): Veredicto =>
  clasificarOperacion(d, entradaDeCatalogo(r.catalogo, f.nombre), f, r.operacionesNuevas);

/** Lo que vale HOY para usar una operación fijada. Una alterada o que el servidor cambió está apagada. */
export function veredictoDeFila(f: FilaFijada, r: ReglasDelServidor): Veredicto {
  const apagada = { clasificacion: 'escritura', estado: 'apagada', motivo: 'esquema_cambiado' } as const;
  const d = definicionIntegra(f);
  if (!d) return { nombre: f.nombre, hashEsquema: f.hashEsquema, sugerida: entradaDeCatalogo(r.catalogo, f.nombre)?.clasificacion ?? null, fijar: false, ...apagada };
  const v = clasificarFila(d, f, r);
  return f.cambiada ? { ...v, ...apagada } : v;
}
