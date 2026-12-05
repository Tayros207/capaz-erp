import { esBorradorTrasContenidoExterno, type Respuesta } from '@capaz/shared';
import { conversacionDelBorrador, LEEN_BORRADORES } from './freno-externo.js';
import { objeto } from './registrar-resultado.js';

// Un borrador que el asistente propuso en OTRA conversación después de leer contenido de fuera puede llevar ese texto: en sus
// argumentos y, por si acaso, en cualquier otro campo libre (argumentos originales, resumen, motivo de descarte, referencia). Al
// asistente le llega SIN nada de eso: que existe, de qué herramienta y módulo, su estado, sus fechas y una nota fija de que se revisa
// en la Bandeja. Como así no trae texto de fuera, leerlo no frena: a quien pregunta «¿qué tengo pendiente?» no se le cierra nada.
// Vale para `borradores_listar` y `borrador_ver`, también pedidas por `herramienta_llamar` (se desenvuelve antes de ejecutar). La
// Bandeja (la pantalla) lo sigue viendo entero. Los de la MISMA conversación llegan tal cual (ver `fuentesCandidatas`).

export const NOTA_DE_BORRADOR_AJENO =
  'Lo propuso el asistente en otra conversación después de leer contenido de fuera: aquí no se muestran sus datos. La persona lo revisa y decide en la Bandeja de borradores.';

/** Lista blanca: solo lo que escribe Capaz (id, códigos, estados y fechas). Un campo nuevo del borrador no pasa hasta nombrarlo aquí. */
const CAMPOS_PROPIOS = ['id', 'herramienta', 'modulo', 'origen', 'prioridad', 'estado', 'corregido', 'propuestoEn', 'resueltoEn'] as const;

/** ¿Lo propuso el asistente tras contenido de fuera en OTRA conversación? Sin conversación conocida, todos lo son (lo más estricto). */
export function esBorradorAjeno(b: unknown, conversacionId: string | null): boolean {
  const ref = objeto(b).origenRef;
  if (typeof ref !== 'string' || !esBorradorTrasContenidoExterno(ref)) return false;
  return conversacionId === null || conversacionDelBorrador(ref) !== conversacionId;
}

function sinTexto(b: unknown): Record<string, unknown> {
  const o = objeto(b);
  const propios = CAMPOS_PROPIOS.filter((k) => Object.hasOwn(o, k)).map((k) => [k, o[k]] as const);
  return { ...Object.fromEntries(propios), resumen: NOTA_DE_BORRADOR_AJENO };
}

const paraElAsistente = (b: unknown, conversacionId: string | null): unknown => (esBorradorAjeno(b, conversacionId) ? sinTexto(b) : b);

/** Lo que recibe el asistente de las herramientas que muestran borradores: los ajenos marcados, sin texto; lo demás, tal cual. */
export function sinTextoDeBorradoresAjenos(nombre: string, r: Respuesta<unknown>, conversacionId: string | null): Respuesta<unknown> {
  if (!r.ok || !LEEN_BORRADORES.has(nombre)) return r;
  const datos = objeto(r.datos);
  const items = datos.items;
  if (Array.isArray(items)) return { ...r, datos: { ...datos, items: items.map((b) => paraElAsistente(b, conversacionId)) } };
  return { ...r, datos: paraElAsistente(r.datos, conversacionId) };
}
