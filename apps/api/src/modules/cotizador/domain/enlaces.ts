// Reglas puras del enlace público de una cotización (B3): token, vigencia y el detalle que ve el cliente.
// El detalle se arma con una LISTA BLANCA: solo salen los campos nombrados aquí. Nunca costo, margen, lista de
// precios, ajuste del cliente, notas internas ni el detalle del cálculo (FICHAS-COTIZADOR-B2-B3, regla 4).
import { cantidadLegible, logoPermitido } from '../../../core/publico/enlace.js';
import { codigoDeCotizacion } from './cotizacion.js';
import type { EstadoDeCotizacion } from './estados.js';

export { BYTES_DE_TOKEN, VENTANA_DE_VISTA_MS, cantidadLegible, contarVista, estadoDeEnlace, hashDeToken, nuevoToken, pareceToken, vencimientoDe, type EstadoDeEnlace } from '../../../core/publico/enlace.js';

/** El enlace sigue a la versión que se envió: si la cotización volvió a borrador o pasó a otra versión, ya no sirve. */
export function enlaceAplica(e: { version: number }, c: { versionActual: number; estado: string }): boolean {
  return e.version === c.versionActual && c.estado !== 'borrador';
}

/** Con el enlace se puede aprobar o rechazar solo mientras la cotización está abierta. */
export const admiteDecision = (estado: string): boolean => estado === 'emitida' || estado === 'enviada';

// --- Detalle público ---

export type EntradaDeDetalle = {
  empresa: { razonSocial: string | null; ruc: string | null; direccionFiscal: string | null; telefono: string | null; correo: string | null; pieDeDocumento: string | null; logoDataUrl: string | null } | null;
  cotizacion: { numero: number | null; anio: number | null; estado: string; titulo: string; clienteNombre: string | null; validaHasta: string | null; lineasAceptadas: unknown };
  version: { version: number; conOpciones: boolean; igvPorcentaje: number; subtotalCentimos: number; igvCentimos: number; totalCentimos: number; condiciones: unknown };
  lineas: ReadonlyArray<{ posicion: number; descripcion: string; unidad: string; cantidadMilesimas: number; importeCentimos: number; totalCentimos: number }>;
};

export type DetallePublico = {
  empresa: { razonSocial: string; ruc: string | null; direccion: string | null; telefono: string | null; correo: string | null; pie: string | null; logo: string | null };
  codigo: string;
  version: number;
  estado: EstadoDeCotizacion;
  titulo: string;
  cliente: string | null;
  validaHasta: string | null;
  conOpciones: boolean;
  igvPorcentaje: number;
  lineas: Array<{ posicion: number; descripcion: string; cantidad: string; importeCentimos: number; totalCentimos: number; aceptada: boolean }>;
  subtotalCentimos: number;
  igvCentimos: number;
  totalCentimos: number;
  condiciones: Array<{ etiqueta: string; valor: string }>;
  puedeDecidir: boolean;
};

const ESTADOS: readonly string[] = ['borrador', 'emitida', 'enviada', 'aceptada', 'rechazada', 'anulada'];
const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const ETIQUETAS_DE_CONDICION = [
  ['plazoEntrega', 'Plazo de entrega'],
  ['formaPago', 'Forma de pago'],
  ['tolerancia', 'Tolerancia'],
  ['noIncluye', 'No incluye'],
] as const;

function condicionesVisibles(crudas: unknown): DetallePublico['condiciones'] {
  const k = (crudas && typeof crudas === 'object' ? crudas : {}) as Record<string, unknown>;
  return ETIQUETAS_DE_CONDICION.flatMap(([clave, etiqueta]) => (texto(k[clave]) ? [{ etiqueta, valor: texto(k[clave]) }] : []));
}

function posicionesAceptadas(crudas: unknown): number[] {
  return Array.isArray(crudas) ? crudas.filter((p): p is number => Number.isInteger(p)) : [];
}

/** Arma lo que ve el cliente. Cada campo de salida se copia por su nombre: lo que no se nombra aquí no sale. */
export function armarDetallePublico(e: EntradaDeDetalle): DetallePublico {
  const estado = (ESTADOS.includes(e.cotizacion.estado) ? e.cotizacion.estado : 'anulada') as EstadoDeCotizacion;
  const aceptadas = posicionesAceptadas(e.cotizacion.lineasAceptadas);
  const emp = e.empresa;
  return {
    empresa: {
      razonSocial: texto(emp?.razonSocial) || 'Empresa',
      ruc: texto(emp?.ruc) || null,
      direccion: texto(emp?.direccionFiscal) || null,
      telefono: texto(emp?.telefono) || null,
      correo: texto(emp?.correo) || null,
      pie: texto(emp?.pieDeDocumento) || null,
      logo: logoPermitido(emp?.logoDataUrl),
    },
    codigo: codigoDeCotizacion(e.cotizacion.numero, e.cotizacion.anio, e.version.version),
    version: e.version.version,
    estado,
    titulo: e.cotizacion.titulo,
    cliente: texto(e.cotizacion.clienteNombre) || null,
    validaHasta: e.cotizacion.validaHasta,
    conOpciones: e.version.conOpciones,
    igvPorcentaje: e.version.igvPorcentaje,
    lineas: [...e.lineas]
      .sort((a, b) => a.posicion - b.posicion)
      .map((l) => ({ posicion: l.posicion, descripcion: l.descripcion, cantidad: cantidadLegible(l.cantidadMilesimas, l.unidad), importeCentimos: l.importeCentimos, totalCentimos: l.totalCentimos, aceptada: aceptadas.includes(l.posicion) })),
    subtotalCentimos: e.version.subtotalCentimos,
    igvCentimos: e.version.igvCentimos,
    totalCentimos: e.version.totalCentimos,
    condiciones: condicionesVisibles(e.version.condiciones),
    puedeDecidir: admiteDecision(estado),
  };
}
