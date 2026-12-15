import { formatearSoles, type ResumenDePagosDto } from '@capaz/shared';
import type { TonoDeCifra } from '../../../shared/ui/cifra.tsx';

// Lógica pura del resumen: las tarjetas por moneda y las barras del gasto por categoría.

type Moneda = ResumenDePagosDto['monedas'][number];
export type TarjetaDeResumen = { id: string; etiqueta: string; valor: string; tono: TonoDeCifra; ayuda: string };

const cantidad = (n: number) => `${n} ${n === 1 ? 'pago' : 'pagos'}`;

/** Las seis cifras de una moneda: lo pendiente, aprobado, en lote, pagado hoy y esta semana, y lo vencido (en rojo si hay). */
export function tarjetasDeResumen(m: Moneda): TarjetaDeResumen[] {
  const t = (id: string, etiqueta: string, c: { cantidad: number; montoCentimos: number }, tono: TonoDeCifra): TarjetaDeResumen => ({
    id, etiqueta, valor: formatearSoles(c.montoCentimos), tono, ayuda: cantidad(c.cantidad),
  });
  return [
    t('pendiente', 'Por aprobar', m.pendientePorAprobar, m.pendientePorAprobar.cantidad > 0 ? 'aviso' : 'neutro'),
    t('aprobado', 'Aprobado sin pagar', m.aprobadoSinPagar, 'neutro'),
    t('lote', 'En lote', m.enLote, 'neutro'),
    t('hoy', 'Pagado hoy', m.pagadoHoy, m.pagadoHoy.cantidad > 0 ? 'exito' : 'neutro'),
    t('semana', 'Pagado esta semana', m.pagadoEstaSemana, m.pagadoEstaSemana.cantidad > 0 ? 'exito' : 'neutro'),
    t('vencidos', 'Vencidos', m.vencidos, m.vencidos.cantidad > 0 ? 'peligro' : 'neutro'),
  ];
}

/** La moneda en soles siempre; la de dólares solo si tiene algún movimiento (todo pago es en soles hoy). */
export function monedasParaMostrar(monedas: readonly Moneda[]): Moneda[] {
  const llevaAlgo = (m: Moneda) => [m.pendientePorAprobar, m.aprobadoSinPagar, m.enLote, m.pagadoHoy, m.pagadoEstaSemana, m.vencidos].some((c) => c.cantidad > 0);
  return monedas.filter((m) => m.moneda === 'PEN' || llevaAlgo(m));
}

export type BarraDeCategoria = { clave: string; categoria: string; texto: string; ayuda: string; porcentaje: number };

/** Cada categoría con su monto y el ancho de su barra respecto de la mayor (entero de 0 a 100); de mayor a menor gasto. */
export function barrasDeCategoria(items: ResumenDePagosDto['gastoPorCategoria'], moneda: 'PEN' | 'USD' = 'PEN'): BarraDeCategoria[] {
  const de = items.filter((i) => i.moneda === moneda).sort((a, b) => b.montoCentimos - a.montoCentimos);
  const mayor = de[0]?.montoCentimos ?? 0;
  return de.map((i) => ({
    clave: i.categoriaId ?? `sin-${i.categoria}`,
    categoria: i.categoria,
    texto: formatearSoles(i.montoCentimos),
    ayuda: cantidad(i.cantidad),
    porcentaje: mayor > 0 ? Math.max(2, Math.round((i.montoCentimos / mayor) * 100)) : 0,
  }));
}

export const textoDelRangoDeGasto = (desde: string, hasta: string): string => {
  const dia = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
  return `Del ${dia(desde)} al ${dia(hasta)}`;
};
