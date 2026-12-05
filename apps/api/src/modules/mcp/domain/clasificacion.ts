import { createHash } from 'node:crypto';
import type { Clasificacion, OperacionDeCatalogo, PoliticaDeNuevas, ServidorDeCatalogo } from './catalogo.js';
import { dentroDeTopes, sanearEsquema } from './esquemas.js';

// Clasificación de las operaciones (herramientas) que publica un servidor MCP y su fijado por hash.
//
// Regla de oro: una operación es LECTURA solo si una revisión lo dice Y su definición es la revisada:
//  - el catálogo del código con `hashEsquema` igual al de la definición actual, o
//  - un administrador que la revisó (queda fijada con su hash en `core.mcp_operaciones`).
// Las anotaciones del propio servidor (`readOnlyHint` y demás) NO cuentan: son pistas que el servidor controla.
// Todo lo demás es ESCRITURA (aprobación de una persona en pantalla) o queda APAGADO. Si la definición cambia
// respecto de la fijada o de la del catálogo, la operación se apaga hasta que alguien la vuelva a revisar.

export type EstadoDeOperacion = 'activa' | 'apagada';
export type MotivoDeEstado =
  | 'catalogo_confirmado'
  | 'revisada'
  | 'sin_confirmar'
  | 'sin_clasificar'
  | 'esquema_cambiado'
  | 'nombre_invalido'
  | 'nombre_duplicado'
  | 'esquema_no_soportado';

/** Lo que importa de una herramienta MCP (estructuralmente compatible con `Tool` del SDK). */
export type DefinicionDeOperacion = {
  name: string;
  title?: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  annotations?: Record<string, unknown>;
  execution?: Record<string, unknown>;
};

/** Una fila de `core.mcp_operaciones`. Sin `revisadaPor` es solo el primer hash visto: nunca da lectura. */
export type OperacionFijada = { nombre: string; hashEsquema: string; clasificacion: Clasificacion; estado: EstadoDeOperacion; revisadaPor: string | null };

export type Veredicto = {
  nombre: string;
  hashEsquema: string;
  clasificacion: Clasificacion;
  estado: EstadoDeOperacion;
  motivo: MotivoDeEstado;
  /** Lo que sugiere el catálogo (para mostrarlo al revisar), o `null`. */
  sugerida: Clasificacion | null;
  /** No hay fila fijada: guardar este primer hash visto (como escritura, sin revisión). */
  fijar: boolean;
};

export const NOMBRE_DE_OPERACION = /^[A-Za-z0-9_.-]{1,128}$/;
export const HASH_DE_ESQUEMA = /^[0-9a-f]{64}$/;
/** Topes de una definición entera (el mismo tamaño que acepta `core.mcp_operaciones.definicion`). */
export const MAX_PROFUNDIDAD_DEFINICION = 64;
export const MAX_BYTES_DEFINICION = 200_000;

/** JSON con las claves ordenadas: la misma definición da el mismo texto sin importar el orden en que llegó. */
export function canonico(valor: unknown): string {
  if (valor === null || typeof valor !== 'object') return JSON.stringify(valor) ?? 'null';
  if (Array.isArray(valor)) return `[${valor.map((v) => (v === undefined ? 'null' : canonico(v))).join(',')}]`;
  const pares = Object.keys(valor)
    .filter((k) => (valor as Record<string, unknown>)[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonico((valor as Record<string, unknown>)[k])}`);
  return `{${pares.join(',')}}`;
}

/** Solo lo que entra en la huella: es lo único que se guarda al fijar una operación. */
export const loQueDefine = ({ name, title, description, inputSchema, outputSchema, annotations, execution }: DefinicionDeOperacion) => ({ name, title, description, inputSchema, outputSchema, annotations, execution });

/**
 * ¿Se puede recorrer sin agotar la pila ni la memoria? Se mide SIN recursión antes de serializar (auditoría A6:
 * un JSON muy hondo hacía lanzar `RangeError` al calcular el hash).
 */
export function definicionManejable(d: DefinicionDeOperacion): boolean {
  const def = loQueDefine(d);
  if (!dentroDeTopes(def, MAX_PROFUNDIDAD_DEFINICION, 200_000)) return false;
  return canonico(def).length <= MAX_BYTES_DEFINICION;
}

/**
 * sha256 de lo que define a la operación: nombre, textos, esquemas, anotaciones y ejecución (no `_meta` ni iconos).
 * Una definición inmanejable recibe un hash fijo por nombre: nunca se puede activar.
 */
export function hashDeOperacion(d: DefinicionDeOperacion): string {
  const texto = definicionManejable(d) ? canonico(loQueDefine(d)) : `no_manejable:${String(d.name)}`;
  return createHash('sha256').update(texto).digest('hex');
}

const esquemasSoportados = (d: DefinicionDeOperacion) => sanearEsquema(d.inputSchema).ok && (d.outputSchema === undefined || sanearEsquema(d.outputSchema).ok);

type Base = Pick<Veredicto, 'nombre' | 'hashEsquema' | 'sugerida' | 'fijar'>;
const apagada = (b: Base, motivo: MotivoDeEstado): Veredicto => ({ ...b, clasificacion: 'escritura', estado: 'apagada', motivo });

/** Clasifica UNA operación (sin mirar duplicados). */
export function clasificarOperacion(d: DefinicionDeOperacion, entrada: OperacionDeCatalogo | undefined, fijada: OperacionFijada | undefined, nuevas: PoliticaDeNuevas): Veredicto {
  const b: Base = { nombre: d.name, hashEsquema: hashDeOperacion(d), sugerida: entrada?.clasificacion ?? null, fijar: !fijada };
  if (!NOMBRE_DE_OPERACION.test(d.name)) return { ...apagada(b, 'nombre_invalido'), fijar: false };
  if (!definicionManejable(d)) return { ...apagada(b, 'esquema_no_soportado'), fijar: false };
  if (!esquemasSoportados(d)) return apagada(b, 'esquema_no_soportado');
  if (fijada && fijada.hashEsquema !== b.hashEsquema) return apagada(b, 'esquema_cambiado');
  if (fijada?.revisadaPor) return { ...b, clasificacion: fijada.clasificacion, estado: fijada.estado, motivo: 'revisada' };
  if (entrada?.hashEsquema) {
    if (entrada.hashEsquema !== b.hashEsquema) return apagada(b, 'esquema_cambiado');
    return { ...b, clasificacion: entrada.clasificacion, estado: 'activa', motivo: 'catalogo_confirmado' };
  }
  if (entrada) return { ...b, clasificacion: 'escritura', estado: 'activa', motivo: 'sin_confirmar' };
  return { ...b, clasificacion: 'escritura', estado: nuevas === 'apagada' ? 'apagada' : 'activa', motivo: 'sin_clasificar' };
}

/** Clasifica todo un `tools/list`. Un nombre repetido apaga todas sus copias: no se sabe cuál es la verdadera. */
export function clasificarOperaciones(
  defs: readonly DefinicionDeOperacion[],
  c: { catalogo: ServidorDeCatalogo | null; fijadas: readonly OperacionFijada[]; operacionesNuevas: PoliticaDeNuevas },
): Veredicto[] {
  const veces = new Map<string, number>();
  for (const d of defs) veces.set(d.name, (veces.get(d.name) ?? 0) + 1);
  const fijadas = new Map(c.fijadas.map((f) => [f.nombre, f]));
  const operaciones = c.catalogo?.operaciones ?? {};
  return defs.map((d) => {
    const entrada = Object.hasOwn(operaciones, d.name) ? operaciones[d.name] : undefined;
    const v = clasificarOperacion(d, entrada, fijadas.get(d.name), c.operacionesNuevas);
    return (veces.get(d.name) ?? 0) > 1 ? { ...apagada(v, 'nombre_duplicado'), fijar: false } : v;
  });
}

/** Se puede usar sin aprobación de una persona. */
export const esLecturaActiva = (v: Pick<Veredicto, 'clasificacion' | 'estado'>): boolean => v.estado === 'activa' && v.clasificacion === 'lectura';
/** Se puede pedir (si es escritura, con aprobación de una persona en pantalla). */
export const estaActiva = (v: Pick<Veredicto, 'estado'>): boolean => v.estado === 'activa';

export class RevisionInvalida extends Error {
  constructor(mensaje: string) {
    super(mensaje);
    this.name = 'RevisionInvalida';
  }
}

/**
 * Un administrador revisa una operación: fija su hash actual con la clasificación y el estado que eligió.
 * `hashVisto` es el hash que tenía en pantalla: si la definición cambió mientras revisaba, la revisión no vale.
 */
export function revisarOperacion(
  actual: Veredicto,
  decision: { hashVisto: string; clasificacion: Clasificacion; estado: EstadoDeOperacion },
  revisor: string,
): OperacionFijada {
  if (decision.hashVisto !== actual.hashEsquema) throw new RevisionInvalida('La operación cambió mientras la revisabas: vuelve a cargarla.');
  const irreparable = actual.motivo === 'nombre_invalido' || actual.motivo === 'nombre_duplicado' || actual.motivo === 'esquema_no_soportado';
  if (irreparable && decision.estado === 'activa') throw new RevisionInvalida('Esta operación no se puede activar: su nombre o su esquema no son válidos.');
  return { nombre: actual.nombre, hashEsquema: actual.hashEsquema, clasificacion: decision.clasificacion, estado: decision.estado, revisadaPor: revisor };
}

/** Para confirmar el catálogo con una cuenta de prueba: nombre y hash de cada definición, listos para copiar. */
export const hashesParaCatalogo = (defs: readonly DefinicionDeOperacion[]): { nombre: string; hashEsquema: string }[] =>
  defs.map((d) => ({ nombre: d.name, hashEsquema: hashDeOperacion(d) })).sort((a, b) => a.nombre.localeCompare(b.nombre));
