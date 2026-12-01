// La cuenta regresiva de una entrega, para verla de un vistazo en el tablero del taller. Lógica pura.

export type Plazo = { texto: string; tono: 'peligro' | 'aviso' | 'info' | 'neutro' };

export function plazoDe(entregaEl: string | null, hoy: string): Plazo {
  if (!entregaEl) return { texto: 'Sin fecha de entrega', tono: 'neutro' };
  const d = Math.round((Date.parse(`${entregaEl}T00:00:00Z`) - Date.parse(`${hoy}T00:00:00Z`)) / 86_400_000);
  if (d < 0) return { texto: d === -1 ? 'Atrasado 1 día' : `Atrasado ${-d} días`, tono: 'peligro' };
  if (d === 0) return { texto: 'Entregar hoy', tono: 'aviso' };
  if (d === 1) return { texto: 'Entregar mañana', tono: 'aviso' };
  return { texto: `Faltan ${d} días`, tono: 'info' };
}

/** Primero lo que más urge; sin fecha, al final. */
export const porUrgencia = (a: { entregaEl: string | null }, b: { entregaEl: string | null }): number =>
  (a.entregaEl ?? '9999-99-99').localeCompare(b.entregaEl ?? '9999-99-99');
