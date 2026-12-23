import type { TonoDeInsignia } from './insignia.tsx';

export type TipoDeEntidad = 'cliente' | 'pedido' | 'deuda' | 'movimiento' | 'producto' | 'cotizacion' | 'orden_trabajo' | 'articulo' | 'oportunidad' | 'borrador' | 'maquina' | 'pagos_personal' | 'tributo';

// Rutas verificadas en `core/clientes/rutas.tsx`, `modules/ordenes/rutas.tsx` y `modules/registro/rutas.tsx`, `core/productos/rutas.tsx` y `modules/cotizador/rutas.tsx`.
// Un solo lugar: si una ficha cambia de dirección, cambia aquí y todos los enlaces del sistema la siguen.
const RUTAS: Record<TipoDeEntidad, (id: string) => string> = {
  cliente: (id) => `/clientes/${id}`,
  pedido: (id) => `/m/ordenes/${id}`,
  deuda: (id) => `/m/registro/deudas/${id}`,
  movimiento: (id) => `/m/registro/movimientos/${id}`,
  producto: (id) => `/productos/${id}`,
  cotizacion: (id) => `/m/cotizador/cotizaciones/${id}`,
  orden_trabajo: (id) => `/m/produccion/${id}`,
  articulo: (id) => `/m/insumos/articulos/${id}`,
  oportunidad: (id) => `/m/crm/oportunidades/${id}`,
  borrador: (id) => `/bandeja/${id}`,
  maquina: (id) => `/m/produccion/maquinas?ver=${id}`,
  // No es una ficha: la tarjeta «toca pagar al personal» de Mi día lleva a la lista de a quién pagar.
  pagos_personal: () => '/m/personal/pagos',
  tributo: (id) => rutaDeTributo(id),
};

/** Dónde se resuelve un aviso de tributos: anotar las ventas o las compras de un mes, el RUC de la empresa o ver la estimación. */
function rutaDeTributo(id: string): string {
  const [que, mes = ''] = id.split(':');
  const m = encodeURIComponent(mes);
  if (que === 'ventas') return `/comprobantes?ver=ventas&mes=${m}`;
  if (que === 'compras') return `/comprobantes?mes=${m}`;
  if (que === 'empresa') return '/ajustes/empresa';
  return mes ? `/tributos?mes=${m}` : '/tributos';
}

export const rutaDeEntidad = (tipo: TipoDeEntidad, id: string): string => RUTAS[tipo](id);

/** Iniciales de un nombre (hasta dos letras) para el avatar de un chip. */
export function inicialesDe(nombre: string): string {
  const p = nombre.trim().split(/\s+/);
  return ((p[0]?.[0] ?? '') + (p[1]?.[0] ?? '')).toUpperCase() || '?';
}

const TONOS_POR_ESTADO: Array<[RegExp, TonoDeInsignia]> = [
  [/(pagad|cobrad|entregad|aceptad|ganad|complet|activ|aprobad|recibid|al d[ií]a)/i, 'exito'],
  [/(vencid|atrasad|anulad|cancelad|perdid|rechazad|descartad|fall)/i, 'peligro'],
  [/(pendiente|parcial|borrador|prueba|solo lectura|suspendid|por aprobar)/i, 'aviso'],
  [/(proceso|producci[oó]n|emitid|enviad|confirmad|abiert)/i, 'info'],
];

/** Tono de una insignia según el texto del estado: el mismo estado se ve igual en todos los módulos. */
export function tonoDeEstado(estado: string): TonoDeInsignia {
  return TONOS_POR_ESTADO.find(([re]) => re.test(estado))?.[1] ?? 'neutro';
}
