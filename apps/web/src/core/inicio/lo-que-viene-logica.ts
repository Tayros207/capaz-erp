// «Dinero que viene»: lo que falta cobrar y pagar, repartido por semanas según su vencimiento. Lógica pura.

export type DeudaPorVencer = { saldoCentimos: number; venceEn: string | null };
export type Tramo = { clave: 'vencido' | 's1' | 's2' | 's34' | 'despues'; titulo: string; entra: number; sale: number };

const dias = (desde: string, hasta: string) => Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);

/** En qué tramo cae un vencimiento; sin fecha va en «más adelante». */
export function tramoDe(venceEn: string | null, hoy: string): Tramo['clave'] {
  if (!venceEn) return 'despues';
  const d = dias(hoy, venceEn);
  if (d < 0) return 'vencido';
  if (d < 7) return 's1';
  if (d < 14) return 's2';
  return d < 28 ? 's34' : 'despues';
}

const TITULOS: ReadonlyArray<[Tramo['clave'], string]> = [['vencido', 'Ya venció'], ['s1', 'Estos 7 días'], ['s2', 'La otra semana'], ['s34', 'En 3 y 4 semanas'], ['despues', 'Más adelante o sin fecha']];

export function repartir(porCobrar: readonly DeudaPorVencer[], porPagar: readonly DeudaPorVencer[], hoy: string): Tramo[] {
  const suma = (lista: readonly DeudaPorVencer[], clave: Tramo['clave']) => lista.filter((d) => tramoDe(d.venceEn, hoy) === clave).reduce((s, d) => s + d.saldoCentimos, 0);
  return TITULOS.map(([clave, titulo]) => ({ clave, titulo, entra: suma(porCobrar, clave), sale: suma(porPagar, clave) }));
}

/** El ancho de cada barra respecto de la más grande; lo que no es cero siempre se ve. */
export const anchoDeBarra = (valor: number, maximo: number): number => (valor <= 0 || maximo <= 0 ? 0 : Math.max(4, Math.round((valor / maximo) * 100)));
