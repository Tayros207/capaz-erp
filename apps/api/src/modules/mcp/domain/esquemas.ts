import { limpiarTextoExterno } from './contenido-externo.js';
import { MAX_BYTES_ESQUEMA, MAX_PROFUNDIDAD_ESQUEMA } from './limites.js';

// Los esquemas JSON que publica un servidor MCP son contenido NO confiable. Antes de compilarlos para validar se
// RECONSTRUYEN con una lista blanca (auditoría A2: un saneado por lista negra se saltaba con `$ref` a posiciones no
// recorridas y con una clave propia `__proto__`):
//  - solo pasan palabras de JSON Schema conocidas; lo demás se descarta (más permisivo, nunca más estricto: el
//    servidor sigue validando del todo);
//  - los objetos nuevos no tienen prototipo, y una clave `__proto__`, `constructor` o `prototype` rechaza el esquema;
//  - tampoco `uniqueItems`: con objetos, el validador lo compara todo contra todo (cuadrático con 256 kB de datos);
//  - nunca pasan `pattern` ni `patternProperties`: una expresión regular ajena puede colgar el proceso (ReDoS). Donde
//    había `patternProperties`, el nodo deja de aplicar reglas a las propiedades adicionales;
//  - una referencia solo puede ser `#`, `#/$defs/<nombre>` o `#/definitions/<nombre>` (de la raíz, y que exista);
//  - tope de tamaño, de profundidad y de nodos, medidos SIN recursión (un JSON muy hondo no agota la pila).

export type EsquemaJson = Record<string, unknown>;
export type MotivoDeEsquema = 'forma' | 'muy_grande' | 'muy_profundo' | 'referencia_no_admitida' | 'clave_prohibida';
export type EsquemaSaneado = { ok: true; esquema: EsquemaJson } | { ok: false; motivo: MotivoDeEsquema };

class EsquemaRechazado extends Error {
  constructor(readonly motivo: MotivoDeEsquema) {
    super(motivo);
  }
}

/** Un subesquema (o, en `items`/`additionalItems` de draft-07, una lista de subesquemas). */
const UNICO = new Set(['additionalProperties', 'items', 'additionalItems', 'contains', 'not', 'if', 'then', 'else', 'propertyNames', 'unevaluatedProperties', 'unevaluatedItems']);
const LISTA = new Set(['allOf', 'anyOf', 'oneOf', 'prefixItems']);
const MAPA = new Set(['properties', '$defs', 'definitions', 'dependentSchemas']);
/** Palabras con un valor (no un subesquema) que se copian tal cual. */
const VALORES = new Set(['type', 'enum', 'const', 'multipleOf', 'maximum', 'exclusiveMaximum', 'minimum', 'exclusiveMinimum', 'maxLength', 'minLength', 'maxItems', 'minItems', 'maxContains', 'minContains', 'maxProperties', 'minProperties', 'required', 'format']);
/** Solo para mostrar (`esquemaParaMostrar`), limpias y recortadas. */
const TEXTOS = new Set(['title', 'description']);
const PROHIBIDAS = new Set(['__proto__', 'constructor', 'prototype']);
const REFERENCIA = /^#(?:\/(\$defs|definitions)\/([A-Za-z0-9_.-]{1,100}))?$/;
const MAX_NODOS = 70_000;
const MAX_TEXTO_EN_ESQUEMA = 500;

const esObjeto = (x: unknown): x is EsquemaJson => x !== null && typeof x === 'object' && !Array.isArray(x);
const nuevo = (): EsquemaJson => Object.create(null) as EsquemaJson;

/** ¿El valor JSON cabe en estos topes de profundidad y de nodos? Sin recursión. */
export function dentroDeTopes(valor: unknown, maxProfundidad: number, maxNodos = MAX_NODOS): boolean {
  const pila: [unknown, number][] = [[valor, 0]];
  let nodos = 0;
  while (pila.length > 0) {
    const [v, p] = pila.pop()!;
    if (++nodos > maxNodos || p > maxProfundidad) return false;
    if (v !== null && typeof v === 'object') for (const hijo of Object.values(v as object)) pila.push([hijo, p + 1]);
  }
  return true;
}

type Recorrido = { refs: { tipo: string; nombre: string }[]; conTextos: boolean };

function nombres(v: unknown): string[] {
  if (!esObjeto(v)) throw new EsquemaRechazado('forma');
  const claves = Object.keys(v);
  if (claves.some((k) => PROHIBIDAS.has(k))) throw new EsquemaRechazado('clave_prohibida');
  return claves;
}

function mapa(v: unknown, r: Recorrido, p: number, cada: (x: unknown) => unknown = (x) => sanearNodo(x, r, p)): EsquemaJson {
  const salida = nuevo();
  for (const n of nombres(v)) salida[n] = cada((v as EsquemaJson)[n]);
  return salida;
}

function referencia(v: unknown, r: Recorrido): string {
  const m = typeof v === 'string' ? REFERENCIA.exec(v) : null;
  if (!m) throw new EsquemaRechazado('referencia_no_admitida');
  if (m[1]) r.refs.push({ tipo: m[1], nombre: m[2]! });
  return v as string;
}

function palabra(k: string, v: unknown, r: Recorrido, p: number): unknown {
  if (k === '$ref') return referencia(v, r);
  if (UNICO.has(k)) return Array.isArray(v) ? v.map((x) => sanearNodo(x, r, p + 1)) : sanearNodo(v, r, p + 1);
  if (LISTA.has(k)) {
    if (!Array.isArray(v)) throw new EsquemaRechazado('forma');
    return v.map((x) => sanearNodo(x, r, p + 1));
  }
  if (MAPA.has(k)) return mapa(v, r, p + 1);
  if (k === 'dependentRequired') return mapa(v, r, p + 1, (x) => x);
  if (k === 'dependencies') return mapa(v, r, p + 1, (x) => (Array.isArray(x) ? x : sanearNodo(x, r, p + 1)));
  if (VALORES.has(k)) return v;
  if (r.conTextos && TEXTOS.has(k) && typeof v === 'string') return limpiarTextoExterno(v, MAX_TEXTO_EN_ESQUEMA).texto;
  return undefined;
}

function sanearNodo(nodo: unknown, r: Recorrido, p: number): unknown {
  if (typeof nodo === 'boolean') return nodo;
  if (p > MAX_PROFUNDIDAD_ESQUEMA) throw new EsquemaRechazado('muy_profundo');
  const salida = nuevo();
  for (const k of nombres(nodo)) {
    const v = palabra(k, (nodo as EsquemaJson)[k], r, p);
    if (v !== undefined) salida[k] = v;
  }
  if ('patternProperties' in (nodo as EsquemaJson)) {
    // Las propiedades que cubría `patternProperties` ya no deben caer en estas reglas.
    delete salida.additionalProperties;
    delete salida.unevaluatedProperties;
  }
  return salida;
}

function sanear(esquema: unknown, conTextos: boolean): EsquemaSaneado {
  try {
    if (!esObjeto(esquema)) return { ok: false, motivo: 'forma' };
    if (!dentroDeTopes(esquema, MAX_PROFUNDIDAD_ESQUEMA * 2)) return { ok: false, motivo: 'muy_profundo' };
    if (JSON.stringify(esquema).length > MAX_BYTES_ESQUEMA) return { ok: false, motivo: 'muy_grande' };
    const r: Recorrido = { refs: [], conTextos };
    const salida = sanearNodo(esquema, r, 0) as EsquemaJson;
    if (typeof esquema.$schema === 'string') salida.$schema = esquema.$schema;
    // Cada referencia nombrada debe existir en la raíz saneada.
    for (const ref of r.refs) if (!esObjeto(salida[ref.tipo]) || !Object.hasOwn(salida[ref.tipo] as object, ref.nombre)) return { ok: false, motivo: 'referencia_no_admitida' };
    return { ok: true, esquema: salida };
  } catch (error) {
    if (error instanceof EsquemaRechazado) return { ok: false, motivo: error.motivo };
    return { ok: false, motivo: 'forma' };
  }
}

/** El esquema listo para compilar, o por qué no se acepta. Nunca lanza. */
export const sanearEsquema = (esquema: unknown): EsquemaSaneado => sanear(esquema, false);

/**
 * El esquema para MOSTRARLO (a una persona o al modelo): la misma lista blanca más títulos y descripciones, limpios y
 * recortados. Si no se acepta, `{}`. Objeto común (con prototipo), listo para serializar.
 */
export function esquemaParaMostrar(esquema: unknown): EsquemaJson {
  const r = sanear(esquema, true);
  return r.ok ? (JSON.parse(JSON.stringify(r.esquema)) as EsquemaJson) : {};
}
