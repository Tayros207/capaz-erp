// La agenda del negocio: qué se entrega, qué se cobra, qué se paga y a quién llamar, por día. Lógica pura.
// Los días son `AAAA-MM-DD` de calendario (sin horas ni zonas).

export type ClaseDeEvento = 'entrega' | 'cobro' | 'pago' | 'llamada';
export type Evento = { id: string; dia: string; clase: ClaseDeEvento; titulo: string; detalle: string; ruta: string; montoCentimos: number | null; /** Quién lleva la entrega (solo se sabe en las entregas); sirve para «mis cosas». */ responsableId?: string | null };

export const CLASES: ReadonlyArray<{ clase: ClaseDeEvento; texto: string; punto: string }> = [
  { clase: 'entrega', texto: 'Entregas', punto: 'bg-acento-cian' },
  { clase: 'cobro', texto: 'Cobros', punto: 'bg-exito' },
  { clase: 'pago', texto: 'Pagos', punto: 'bg-aviso' },
  { clase: 'llamada', texto: 'Llamadas', punto: 'bg-acento-rosa' },
];

const aFecha = (dia: string) => new Date(`${dia}T00:00:00Z`);
const aDia = (f: Date) => f.toISOString().slice(0, 10);
export const masDias = (dia: string, n: number) => { const f = aFecha(dia); f.setUTCDate(f.getUTCDate() + n); return aDia(f); };

/** `AAAA-MM` más `n` meses. */
export function moverMes(mes: string, n: number): string {
  const f = aFecha(`${mes}-01`);
  f.setUTCMonth(f.getUTCMonth() + n);
  return aDia(f).slice(0, 7);
}

/** Las semanas que muestran ese mes, de lunes a domingo (incluyen días vecinos para completar). */
export function semanasDe(mes: string): string[][] {
  const primero = `${mes}-01`;
  const ultimo = masDias(`${moverMes(mes, 1)}-01`, -1);
  const desde = masDias(primero, -((aFecha(primero).getUTCDay() + 6) % 7));
  const semanas: string[][] = [];
  for (let inicio = desde; inicio <= ultimo; inicio = masDias(inicio, 7)) semanas.push(Array.from({ length: 7 }, (_, i) => masDias(inicio, i)));
  return semanas;
}

export const diaAnterior = (dia: string): string => masDias(dia, -1);

/** Lo que va en el calendario (entre dos días) y lo que quedó atrasado antes de hoy, lo más antiguo primero. */
export function repartir(todos: readonly Evento[], desde: string, hasta: string, hoy: string): { eventos: Evento[]; atrasados: Evento[] } {
  return {
    eventos: todos.filter((e) => e.dia >= desde && e.dia <= hasta),
    atrasados: todos.filter((e) => e.dia < hoy).sort((a, b) => a.dia.localeCompare(b.dia)),
  };
}

export function porDia(eventos: readonly Evento[]): Map<string, Evento[]> {
  const mapa = new Map<string, Evento[]>();
  for (const e of eventos) mapa.set(e.dia, [...(mapa.get(e.dia) ?? []), e]);
  return mapa;
}

const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

export const nombreDelMes = (mes: string): string => `${MESES[Number(mes.slice(5, 7)) - 1]} ${mes.slice(0, 4)}`;
export const nombreDelDia = (dia: string): string => `${DIAS[aFecha(dia).getUTCDay()]} ${Number(dia.slice(8))} de ${MESES[Number(dia.slice(5, 7)) - 1]!.toLowerCase()}`;
