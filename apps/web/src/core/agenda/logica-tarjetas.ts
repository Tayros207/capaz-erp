import type { ApunteDto } from '@capaz/shared';
import { masDias, type ClaseDeEvento, type Evento } from './logica.ts';

// Las tarjetas del tablero de trabajo: lo que el ERP ya sabe (entregas, cobros, pagos, llamadas) y los apuntes propios, juntos.
// Lógica pura: qué tarjeta va en qué día, qué es «atrasado», «mis cosas» y el orden. «Hoy» siempre viene de quien llama.

export type TarjetaDeTrabajo =
  | { tipo: 'apunte'; clave: string; dia: string | null; apunte: ApunteDto }
  | { tipo: 'erp'; clave: string; dia: string; evento: Evento };

export const tarjetaDeApunte = (apunte: ApunteDto): TarjetaDeTrabajo => ({ tipo: 'apunte', clave: `apunte-${apunte.id}`, dia: apunte.dia, apunte });
export const tarjetaDeEvento = (evento: Evento): TarjetaDeTrabajo => ({ tipo: 'erp', clave: `${evento.clase}-${evento.id}`, dia: evento.dia, evento });

const ORIGEN: Readonly<Record<ClaseDeEvento | 'apunte', string>> = { entrega: 'Entrega', cobro: 'Cobro', pago: 'Pago', llamada: 'Llamada', apunte: 'Apunte' };
const ORDEN_DE_CLASE: Readonly<Record<ClaseDeEvento, number>> = { entrega: 0, cobro: 1, pago: 2, llamada: 3 };

/** De dónde viene la tarjeta, para decirlo en su rótulo. */
export const origenDe = (t: TarjetaDeTrabajo): string => (t.tipo === 'apunte' ? ORIGEN.apunte : ORIGEN[t.evento.clase]);

export const esApuntePendiente = (t: TarjetaDeTrabajo): boolean => t.tipo === 'apunte' && !t.apunte.hecho;

/** Primero lo del ERP (entregas, cobros, pagos, llamadas); luego los apuntes pendientes en su orden y, al final, los hechos. */
export function ordenarDelDia(tarjetas: readonly TarjetaDeTrabajo[]): TarjetaDeTrabajo[] {
  const grupo = (t: TarjetaDeTrabajo) => (t.tipo === 'erp' ? ORDEN_DE_CLASE[t.evento.clase] : t.apunte.hecho ? 9 : 5);
  return [...tarjetas].sort((a, b) => {
    const [ga, gb] = [grupo(a), grupo(b)];
    if (ga !== gb) return ga - gb;
    if (a.tipo === 'apunte' && b.tipo === 'apunte') return a.apunte.posicion - b.apunte.posicion || a.apunte.id.localeCompare(b.apunte.id);
    return a.tipo === 'erp' && b.tipo === 'erp' ? a.evento.titulo.localeCompare(b.evento.titulo, 'es') || a.clave.localeCompare(b.clave) : 0;
  });
}

/** Agrupa por día (cada día en su orden). Los días que no están en `dias` se ignoran. */
export function agruparPorDia(tarjetas: readonly TarjetaDeTrabajo[], dias: readonly string[]): Map<string, TarjetaDeTrabajo[]> {
  const mapa = new Map<string, TarjetaDeTrabajo[]>(dias.map((d) => [d, []]));
  for (const t of tarjetas) if (t.dia !== null) mapa.get(t.dia)?.push(t);
  for (const [dia, lista] of mapa) mapa.set(dia, ordenarDelDia(lista));
  return mapa;
}

/** ¿Hay algo en el domingo de esa semana? Es lo que decide si se muestra esa columna. */
export const hayAlgoEn = (tarjetas: readonly TarjetaDeTrabajo[], dia: string): boolean => tarjetas.some((t) => t.dia === dia);

/** Atrasado = entregas y apuntes sin hacer con fecha anterior a hoy, lo más viejo primero. Lo de hoy, en su orden. */
export function vistaDeHoy(tarjetas: readonly TarjetaDeTrabajo[], hoy: string): { atrasadas: TarjetaDeTrabajo[]; deHoy: TarjetaDeTrabajo[] } {
  const esAtrasada = (t: TarjetaDeTrabajo) => t.dia !== null && t.dia < hoy && (t.tipo === 'apunte' ? !t.apunte.hecho : t.evento.clase === 'entrega');
  // El orden del día se conserva entre las de un mismo día (la ordenación es estable).
  const atrasadas = ordenarDelDia(tarjetas.filter(esAtrasada)).sort((a, b) => (a.dia ?? '').localeCompare(b.dia ?? ''));
  return { atrasadas, deHoy: ordenarDelDia(tarjetas.filter((t) => t.dia === hoy)) };
}

/** «Mis cosas»: mis apuntes y mis entregas (las de los pedidos que llevo). Cobros, pagos y llamadas no tienen responsable aquí: no entran. */
export function soloMias(tarjetas: readonly TarjetaDeTrabajo[], yoId: string): TarjetaDeTrabajo[] {
  return tarjetas.filter((t) => (t.tipo === 'apunte' ? t.apunte.responsableId === yoId : t.evento.clase === 'entrega' && t.evento.responsableId === yoId));
}

/** «Atrasado 1 día», «Atrasado 3 días»; vacío si no lo está. */
export function textoDeAtraso(dia: string | null, hoy: string): string {
  if (dia === null || dia >= hoy) return '';
  let d = 0;
  for (let x = dia; x < hoy && d < 3650; x = masDias(x, 1)) d++;
  return d === 1 ? 'Atrasado 1 día' : `Atrasado ${d} días`;
}

/** Archiva quien lo creó o un administrador (`owner` o `admin`); el servidor lo vuelve a comprobar. */
export const puedeArchivarApunte = (apunte: Pick<ApunteDto, 'creadoPor'>, yo: { usuarioId: string; rol: string | null }): boolean =>
  apunte.creadoPor === yo.usuarioId || yo.rol === 'owner' || yo.rol === 'admin';
