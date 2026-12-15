import type { EntradaDe, EstadoDePagoAProveedor, PagoDto, Yo } from '@capaz/shared';
import type { TonoDeInsignia } from '../../../shared/ui/insignia.tsx';

// Lógica pura de la bandeja de pagos: pestañas, textos de estado y de plazo, qué botones ve cada permiso y los argumentos de los
// listados. Sin React ni red: se prueba en `logica-pagos.spec.ts`. Dinero siempre en céntimos enteros.

// ---- Permisos ----

export type PermisosDePagos = { programar: boolean; aprobar: boolean; ejecutar: boolean; configurar: boolean };

/** Los cuatro permisos de pagos de esta persona. El servidor los da solo en el nivel completo: un lector no tiene ninguno. */
export function permisosDePagos(yo: Pick<Yo, 'permisos'> | null | undefined): PermisosDePagos {
  const tiene = (p: string) => yo?.permisos.includes(`registro:${p}`) ?? false;
  return { programar: tiene('pagos_programar'), aprobar: tiene('pagos_aprobar'), ejecutar: tiene('pagos_ejecutar'), configurar: tiene('pagos_configurar') };
}

export const SIN_PERMISOS_DE_PAGOS: PermisosDePagos = { programar: false, aprobar: false, ejecutar: false, configurar: false };

/** Los comprobantes completos (el archivo) los ven quienes pueden pagar o aprobar. */
export const puedeVerArchivos = (p: PermisosDePagos): boolean => p.ejecutar || p.aprobar;

// ---- Pestañas ----

export type PestanaDePagos = 'por_aprobar' | 'aprobados' | 'lotes' | 'pagados';
export const PESTANAS_DE_PAGOS: ReadonlyArray<{ id: PestanaDePagos; texto: string }> = [
  { id: 'por_aprobar', texto: 'Por aprobar' },
  { id: 'aprobados', texto: 'Aprobados' },
  { id: 'lotes', texto: 'Lotes' },
  { id: 'pagados', texto: 'Pagados' },
];

/** Qué estado de pago lista cada pestaña (los lotes tienen su propia lista). */
export const ESTADO_DE_PESTANA: Readonly<Record<Exclude<PestanaDePagos, 'lotes'>, EstadoDePagoAProveedor>> = {
  por_aprobar: 'pendiente',
  aprobados: 'aprobado',
  pagados: 'pagado',
};

export const esPestana = (valor: string | null): valor is PestanaDePagos => PESTANAS_DE_PAGOS.some((p) => p.id === valor);

/** El tope de cada listado de conteo: más allá se muestra «100+». */
export const TOPE_DE_CONTADOR = 100;

/** El número de la insignia de una pestaña: la cantidad, o «100+» si hay más páginas. Nulo si todavía no se sabe. */
export function textoDeContador(cantidad: number | undefined, hayMas: boolean): string | null {
  if (cantidad === undefined) return null;
  return hayMas || cantidad >= TOPE_DE_CONTADOR ? `${TOPE_DE_CONTADOR}+` : String(cantidad);
}

// ---- Estados ----

export const TEXTO_DE_ESTADO_DE_PAGO: Readonly<Record<EstadoDePagoAProveedor, string>> = {
  pendiente: 'Por aprobar',
  aprobado: 'Aprobado',
  en_lote: 'En lote',
  pagado: 'Pagado',
  rechazado: 'Rechazado',
  anulado: 'Anulado',
};

export const TONO_DE_ESTADO_DE_PAGO: Readonly<Record<EstadoDePagoAProveedor, TonoDeInsignia>> = {
  pendiente: 'aviso',
  aprobado: 'info',
  en_lote: 'info',
  pagado: 'exito',
  rechazado: 'peligro',
  anulado: 'neutro',
};

/** Cuántas aprobaciones lleva un pago pendiente («1 de 2»); en los demás estados, quién lo aprobó o nada. */
export function textoDeAprobaciones(p: Pick<PagoDto, 'estado' | 'aprobadores' | 'aprobacionesNecesarias'>): string | null {
  if (p.estado === 'pendiente') {
    const n = p.aprobadores.length;
    return p.aprobacionesNecesarias > 1 ? `${n} de ${p.aprobacionesNecesarias} aprobaciones` : n > 0 ? '1 de 1 aprobación' : 'Sin aprobar';
  }
  return p.estado === 'aprobado' || p.estado === 'en_lote' ? `${p.aprobadores.length} ${p.aprobadores.length === 1 ? 'aprobación' : 'aprobaciones'}` : null;
}

// ---- Plazo ----

const MS_POR_DIA = 86_400_000;

/** Días de `desde` a `hasta` (`AAAA-MM-DD`); negativo si `hasta` es anterior. Un día no tiene zona: se cuenta en UTC. */
export function diasEntre(desde: string, hasta: string): number {
  const dia = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  return Math.round((dia(hasta) - dia(desde)) / MS_POR_DIA);
}

export type PlazoDePago = { texto: string; tono: 'peligro' | 'aviso' | 'neutro' };

/** Cuánto falta para el vencimiento (o cuánto pasó) y con qué color: rojo si venció, ámbar hasta en tres días. Lo ya cerrado no lleva plazo. */
export function plazoDelPago(venceEn: string, hoy: string, estado: EstadoDePagoAProveedor): PlazoDePago | null {
  if (estado === 'pagado' || estado === 'anulado' || estado === 'rechazado') return null;
  const d = diasEntre(hoy, venceEn);
  if (d < 0) return { texto: d === -1 ? 'Venció ayer' : `Venció hace ${-d} días`, tono: 'peligro' };
  if (d === 0) return { texto: 'Vence hoy', tono: 'aviso' };
  if (d === 1) return { texto: 'Vence mañana', tono: 'aviso' };
  return { texto: `Vence en ${d} días`, tono: d <= 3 ? 'aviso' : 'neutro' };
}

// ---- Filtros y listados ----

export type FiltrosDePagos = { proveedor: { id: string; nombre: string } | null; buscar: string; desde: string; hasta: string };
export const FILTROS_DE_PAGOS_VACIOS: FiltrosDePagos = { proveedor: null, buscar: '', desde: '', hasta: '' };

export const hayFiltros = (f: FiltrosDePagos): boolean => f.proveedor !== null || f.buscar.trim() !== '' || f.desde !== '' || f.hasta !== '';

export const errorDeRangoDePagos = (f: Pick<FiltrosDePagos, 'desde' | 'hasta'>): string | undefined =>
  f.desde && f.hasta && f.desde > f.hasta ? 'La fecha «desde» no puede ser posterior a «hasta».' : undefined;

/** Argumentos de `pagos_listar`: lo vacío no viaja, y un rango al revés tampoco (el servidor lo rechazaría). */
export function argumentosDeListadoDePagos(estado: EstadoDePagoAProveedor, f: FiltrosDePagos, limite: number, cursor?: string): EntradaDe<'pagos_listar'> {
  const args: EntradaDe<'pagos_listar'> = { estado, limite };
  if (f.proveedor) args.proveedorId = f.proveedor.id;
  const buscar = f.buscar.trim();
  if (buscar) args.buscar = buscar.slice(0, 100);
  if (!errorDeRangoDePagos(f)) {
    if (f.desde) args.desde = f.desde;
    if (f.hasta) args.hasta = f.hasta;
  }
  if (cursor) args.cursor = cursor;
  return args;
}

// ---- Qué se puede hacer con un pago ----

/** Solo un pendiente o rechazado se edita (el servidor lo comprueba igual). */
export const sePuedeEditarElPago = (p: Pick<PagoDto, 'estado'>, permisos: PermisosDePagos): boolean => permisos.programar && (p.estado === 'pendiente' || p.estado === 'rechazado');
/** Solo desde pendiente o aprobado; nada se borra. */
export const sePuedeAnularElPago = (p: Pick<PagoDto, 'estado'>, permisos: PermisosDePagos): boolean => permisos.programar && (p.estado === 'pendiente' || p.estado === 'aprobado');
export const sePuedeAprobarElPago = (p: Pick<PagoDto, 'estado'>, permisos: PermisosDePagos): boolean => permisos.aprobar && p.estado === 'pendiente';
/** Se rechaza un pago pendiente o aprobado. */
export const sePuedeRechazarElPago = (p: Pick<PagoDto, 'estado'>, permisos: PermisosDePagos): boolean => permisos.aprobar && (p.estado === 'pendiente' || p.estado === 'aprobado');
export const sePuedeAgregarComprobante = (p: Pick<PagoDto, 'estado'>, permisos: PermisosDePagos): boolean => permisos.ejecutar && p.estado !== 'anulado' && p.estado !== 'rechazado';

/** Qué casillas de selección lleva cada pestaña: por aprobar elige para aprobar o rechazar; aprobados, para armar un lote. */
export function seleccionDePestana(pestana: PestanaDePagos, permisos: PermisosDePagos): 'aprobar' | 'lote' | null {
  if (pestana === 'por_aprobar' && permisos.aprobar) return 'aprobar';
  if (pestana === 'aprobados' && permisos.ejecutar) return 'lote';
  return null;
}

/** Las filas elegidas que siguen en la lista (si cambió el filtro, lo que ya no se ve no se aprueba a ciegas). */
export const seleccionVigente = (seleccion: ReadonlySet<string>, pagos: ReadonlyArray<Pick<PagoDto, 'id'>>): PagoDto['id'][] => {
  const visibles = new Set(pagos.map((p) => p.id));
  return [...seleccion].filter((id) => visibles.has(id));
};

/** Suma de los montos de los pagos elegidos. */
export const totalDeElegidos = (pagos: ReadonlyArray<Pick<PagoDto, 'id' | 'montoCentimos'>>, ids: ReadonlySet<string>): number =>
  pagos.reduce((t, p) => (ids.has(p.id) ? t + p.montoCentimos : t), 0);
