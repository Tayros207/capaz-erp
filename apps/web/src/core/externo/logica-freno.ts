import { fuenteExternaSchema, type FuenteExterna, type MensajeDelAgente } from '@capaz/shared';

// El freno por contenido externo, visto desde la pantalla: si la conversación leyó algo de fuera y de dónde. El freno de
// verdad es código del servidor; aquí solo se avisa. Pura: sin React.

/** `null`: la conversación sigue normal. Con lista vacía: está frenada pero no se sabe por qué. */
export type Freno = { fuentes: FuenteExterna[] } | null;

const clave = (f: FuenteExterna): string => `${f.tipo}:${f.servidorId ?? ''}`;

/** Suma fuentes sin repetir. Una conversación frenada no se suelta: solo se abre una nueva. */
export function unirFreno(previo: Freno, fuentes: readonly FuenteExterna[]): { fuentes: FuenteExterna[] } {
  const porClave = new Map((previo?.fuentes ?? []).map((f) => [clave(f), f]));
  for (const f of fuentes) porClave.set(clave(f), f);
  return { fuentes: [...porClave.values()] };
}

const fuentesDe = (x: unknown): FuenteExterna[] =>
  (Array.isArray(x) ? x : []).flatMap((f) => {
    const r = fuenteExternaSchema.safeParse(f);
    return r.success ? [r.data] : [];
  });

/** Lo que dice la conversación guardada (al recargar o abrir una del historial). */
export function frenoDeLosMensajes(mensajes: readonly Pick<MensajeDelAgente, 'metadatos'>[]): Freno {
  const marcados = mensajes.filter((m) => m.metadatos.fuentesExternas !== undefined || m.metadatos.frenado === true);
  return marcados.length === 0 ? null : unirFreno(null, marcados.flatMap((m) => fuentesDe(m.metadatos.fuentesExternas)));
}

function lugar(f: FuenteExterna, nombreDe: (servidorId: string) => string | null): string {
  if (f.tipo === 'internet') return 'internet';
  if (f.tipo === 'chat_anterior') return 'una conversación anterior';
  if (f.tipo === 'borrador') return 'una propuesta anterior';
  return (f.servidorId ? nombreDe(f.servidorId) : null) ?? (f.catalogo ? 'un servicio conectado' : 'otro servicio');
}

/** «Notion / internet». Vacío si no se sabe. */
export const lugaresDelFreno = (fuentes: readonly FuenteExterna[], nombreDe: (servidorId: string) => string | null): string =>
  [...new Set(fuentes.map((f) => lugar(f, nombreDe)))].join(' / ');

export const textoDelFreno = (lugares: string): string =>
  `Leí contenido de fuera${lugares ? ` (${lugares})` : ''}: desde aquí lo que cambie algo te lo dejo para aprobar. Abre una conversación nueva para volver a lo normal.`;
