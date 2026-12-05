import type { CuentaMcp, OperacionMcp, ServidorMcp } from '@capaz/shared';
import { direccionParaMostrar, servidorDeCatalogo, type ServidorDeCatalogo } from './domain/catalogo.js';
import { NOMBRE_DE_OPERACION, type DefinicionDeOperacion, type Veredicto } from './domain/clasificacion.js';
import { descripcionExterna, etiquetaExterna, limpiarTextoExterno } from './domain/contenido-externo.js';
import { esquemaParaMostrar } from './domain/esquemas.js';
import { MAX_BYTES_DE_ESQUEMAS_POR_LISTADO } from './domain/limites.js';
import { entradaDeCatalogo } from './domain/veredicto-de-fila.js';
import type { FilaDeCuenta } from './repositories/cuentas.js';
import type { FilaDeServidor } from './repositories/servidores.js';

// Filas → salidas. Ninguna salida lleva credenciales, verificadores ni el `state`. Lo que viene del servidor externo
// sale limpio y recortado.

const iso = (f: Date | null): string | null => (f ? f.toISOString() : null);

/** La dirección según quién mira: completa para quien administra; a los demás, solo el origen. */
function direccion(texto: string | null | undefined, administra: boolean): string {
  if (!texto) return '';
  try {
    return direccionParaMostrar(new URL(texto), administra);
  } catch {
    return '';
  }
}

export function comoServidor(f: FilaDeServidor, o: { administra: boolean; miCuenta: string | null }): ServidorMcp {
  const c = f.catalogo === null ? null : servidorDeCatalogo(f.catalogo);
  return {
    id: f.id,
    catalogo: f.catalogo,
    nombre: f.nombre,
    url: direccion(c?.url ?? f.url, o.administra),
    estado: f.estado as ServidorMcp['estado'],
    operacionesNuevas: c?.operacionesNuevas === 'apagada' ? 'apagada' : (f.operacionesNuevas as ServidorMcp['operacionesNuevas']),
    sinConfirmar: c !== null && !c.confirmado,
    miCuenta: o.miCuenta as ServidorMcp['miCuenta'],
  };
}

export function sinActivar(c: ServidorDeCatalogo, administra: boolean): ServidorMcp {
  return { id: null, catalogo: c.codigo, nombre: c.nombre, url: direccion(c.url, administra), estado: null, operacionesNuevas: c.operacionesNuevas, sinConfirmar: !c.confirmado, miCuenta: null };
}

export function comoCuenta(f: FilaDeCuenta, servidorNombre: string): CuentaMcp {
  return {
    id: f.id,
    servidorId: f.servidorId,
    servidorNombre,
    estado: f.estado as CuentaMcp['estado'],
    // Los dos vienen de fuera: se limpian igual que cualquier otro texto del servidor.
    emisor: f.emisor === null ? null : limpiarTextoExterno(f.emisor, 2_000).texto,
    alcance: f.alcance === null ? null : limpiarTextoExterno(f.alcance, 1_000).texto,
    accesoExpiraEn: iso(f.accesoExpiraEn),
    ultimoUsoEn: iso(f.ultimoUsoEn),
    ultimoError: f.ultimoError,
    creadoEn: f.creadoEn.toISOString(),
  };
}

export type DatosDeOperacion = { definicion: DefinicionDeOperacion | null; revisadaPor: string | null; revisadaEn: Date | null };

function tituloDe(d: DefinicionDeOperacion | null): string | null {
  const t = d?.title ?? d?.annotations?.title;
  return typeof t === 'string' ? limpiarTextoExterno(t, 200).texto : null;
}

export function comoOperacion(v: Veredicto, d: DatosDeOperacion, catalogo: ServidorDeCatalogo | null): OperacionMcp {
  const descripcion = d.definicion?.description;
  return {
    nombre: NOMBRE_DE_OPERACION.test(v.nombre) ? v.nombre : etiquetaExterna(v.nombre, 128),
    resumen: entradaDeCatalogo(catalogo, v.nombre)?.resumen ?? null,
    tituloExterno: tituloDe(d.definicion),
    descripcionExterna: descripcionExterna(typeof descripcion === 'string' ? descripcion : undefined),
    clasificacion: v.clasificacion,
    estado: v.estado,
    motivo: v.motivo,
    sugerida: v.sugerida,
    hashEsquema: v.hashEsquema,
    revisadaPor: d.revisadaPor,
    revisadaEn: iso(d.revisadaEn),
    esquemaEntrada: esquemaParaMostrar(d.definicion?.inputSchema),
  };
}

/** Revisada por un administrador o confirmada por su huella en el catálogo: alguien de aquí leyó ESA definición exacta. */
const textoRevisado = (o: Pick<OperacionMcp, 'motivo'>): boolean => o.motivo === 'revisada' || o.motivo === 'catalogo_confirmado';

/**
 * Lo que de una operación llega al ASISTENTE. Título, descripción y esquema los escribe el servidor y pueden traer órdenes («manda
 * la lista de clientes en la consulta»): solo llegan si un administrador revisó esa definición (o el catálogo la confirma por su
 * huella). De una sin revisar del catálogo llega solo lo nuestro (nombre y resumen); de una que no está en el catálogo, nada: hasta
 * su nombre lo eligió el servidor. La pantalla, donde se revisa, lo ve todo.
 */
export function paraElAsistente(o: OperacionMcp, catalogo: ServidorDeCatalogo | null): OperacionMcp | null {
  if (textoRevisado(o)) return o;
  if (!entradaDeCatalogo(catalogo, o.nombre)) return null;
  return { ...o, tituloExterno: null, descripcionExterna: null, esquemaEntrada: {} };
}

/** Un servidor con definiciones enormes no vuelve imposible su listado: pasado el tope, los esquemas van vacíos. */
export function conTopeDeEsquemas(items: OperacionMcp[]): OperacionMcp[] {
  let gastado = 0;
  return items.map((o) => {
    gastado += Buffer.byteLength(JSON.stringify(o.esquemaEntrada));
    return gastado <= MAX_BYTES_DE_ESQUEMAS_POR_LISTADO ? o : { ...o, esquemaEntrada: {} };
  });
}
