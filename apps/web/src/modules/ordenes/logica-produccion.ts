import { AVANCES_DE_PEDIDO, ESTADOS_CON_ETAPA_DE_PEDIDO, type EstadoConEtapaDePedido, type EstadoDePedido, type EtapaDePedidoDto, type PedidoDeListaDto } from '@capaz/shared';
import { formatearSoles } from '../../shared/formato/soles.ts';
import { diaEnZona, ETIQUETA_DE_ESTADO, formatearDia, sumarDias } from './logica.ts';
import { plazoDe, porUrgencia, type Plazo } from './plazo.ts';

// Lógica pura del tablero de producción: columnas por etapa, filtros, a qué etapas puede ir un pedido y cómo se ve una tarjeta
// mientras el servidor contesta. Sin React ni red. Las reglas de fondo (retroceso de un paso, entregado final) las hace cumplir
// el servidor; aquí solo se evita ofrecer lo que seguro va a rechazar.

/** Cuántos días de pedidos entregados se dejan a la vista en la columna «Entregado». */
export const DIAS_DE_ENTREGADOS = 7;

export type ColumnaDeProduccion = {
  id: string;
  titulo: string;
  /** El estado al que pertenece la etapa: se muestra sobre el título. */
  grupo: string;
  estado: EstadoConEtapaDePedido;
  resumen: string;
  filas: PedidoDeListaDto[];
};

export const esEstadoConEtapa = (estado: EstadoDePedido): estado is EstadoConEtapaDePedido => (ESTADOS_CON_ETAPA_DE_PEDIDO as readonly string[]).includes(estado);

/** Las etapas activas en el orden del tablero: por estado (confirmado → entregado) y luego por lugar. */
export function etapasDelTablero(etapas: readonly EtapaDePedidoDto[]): EtapaDePedidoDto[] {
  const orden = (e: EtapaDePedidoDto) => ESTADOS_CON_ETAPA_DE_PEDIDO.indexOf(e.estado);
  return etapas.filter((e) => e.activa).sort((a, b) => orden(a) - orden(b) || a.posicion - b.posicion || a.nombre.localeCompare(b.nombre, 'es') || a.id.localeCompare(b.id));
}

/** La etapa en que se ve el pedido: la que dice el servidor si sigue activa y es de su estado; si no, la primera de su estado (D4). */
export function etapaDelPedido(p: Pick<PedidoDeListaDto, 'estado' | 'etapaId'>, activas: readonly EtapaDePedidoDto[]): EtapaDePedidoDto | null {
  if (!esEstadoConEtapa(p.estado)) return null;
  const deSuEstado = activas.filter((e) => e.estado === p.estado);
  return deSuEstado.find((e) => e.id === p.etapaId) ?? deSuEstado[0] ?? null;
}

// --- Entregados recientes ---

/** El día (en la zona de la empresa) en que se entregó; sin ese dato, el de la fecha de entrega prometida. */
export function diaDeEntrega(p: Pick<PedidoDeListaDto, 'entregadoEn' | 'entregaEl'>, zona: string): string | null {
  return p.entregadoEn ? diaEnZona(new Date(p.entregadoEn), zona) : p.entregaEl;
}

/** Un entregado se deja a la vista si salió en los últimos `DIAS_DE_ENTREGADOS` días; sin ninguna fecha no se puede saber y no se muestra. */
export function esEntregadoReciente(p: Pick<PedidoDeListaDto, 'entregadoEn' | 'entregaEl'>, hoy: string, zona: string): boolean {
  const dia = diaDeEntrega(p, zona);
  return dia !== null && dia >= sumarDias(hoy, -DIAS_DE_ENTREGADOS);
}

// --- Filtros ---

export const FILTROS_DE_FECHA = [
  { valor: 'todas', texto: 'Todas' },
  { valor: 'atrasadas', texto: 'Atrasadas' },
  { valor: 'hoy', texto: 'Hoy' },
  { valor: 'semana', texto: 'Próximos 7 días' },
  { valor: 'sin_fecha', texto: 'Sin fecha' },
] as const;
export type FiltroDeFecha = (typeof FILTROS_DE_FECHA)[number]['valor'];

export type FiltrosDeProduccion = {
  /** `''` todos; `'sin'` sin responsable; si no, el id de la persona. */
  responsableId: string;
  cliente: string;
  fecha: FiltroDeFecha;
};
export const SIN_FILTROS: FiltrosDeProduccion = { responsableId: '', cliente: '', fecha: 'todas' };
export const SIN_RESPONSABLE = 'sin';

export const hayFiltros = (f: FiltrosDeProduccion): boolean => f.responsableId !== '' || f.cliente.trim() !== '' || f.fecha !== 'todas';

const sinTildes = (t: string): string => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function coincideLaFecha(p: Pick<PedidoDeListaDto, 'entregaEl' | 'estado'>, fecha: FiltroDeFecha, hoy: string): boolean {
  const e = p.entregaEl;
  switch (fecha) {
    case 'todas': return true;
    case 'sin_fecha': return e === null;
    case 'atrasadas': return e !== null && e < hoy && p.estado !== 'entregado';
    case 'hoy': return e === hoy;
    case 'semana': return e !== null && e >= hoy && e <= sumarDias(hoy, 7);
  }
}

/** Deja los pedidos que cumplen los tres filtros; el cliente se busca por su nombre o por el código del pedido. */
export function filtrarPedidos(pedidos: readonly PedidoDeListaDto[], f: FiltrosDeProduccion, hoy: string): PedidoDeListaDto[] {
  const buscado = sinTildes(f.cliente.trim());
  return pedidos.filter((p) => {
    if (f.responsableId === SIN_RESPONSABLE ? p.responsableId !== null : f.responsableId !== '' && p.responsableId !== f.responsableId) return false;
    if (buscado !== '' && !sinTildes(`${p.clienteNombre} ${p.codigo}`).includes(buscado)) return false;
    return coincideLaFecha(p, f.fecha, hoy);
  });
}

// --- Columnas ---

const masReciente = (a: PedidoDeListaDto, b: PedidoDeListaDto): number => (b.entregadoEn ?? b.actualizadoEn).localeCompare(a.entregadoEn ?? a.actualizadoEn);

type OpcionesDeColumnas = { hoy: string; zona: string; filtros: FiltrosDeProduccion };

/**
 * Una columna por etapa activa, en el orden del tablero. Los borradores y cancelados no están en producción; los entregados solo
 * si salieron hace poco. Lo más urgente va arriba; en «entregado», lo último entregado.
 */
export function columnasDeProduccion(etapas: readonly EtapaDePedidoDto[], pedidos: readonly PedidoDeListaDto[], o: OpcionesDeColumnas): ColumnaDeProduccion[] {
  const activas = etapasDelTablero(etapas);
  const visibles = filtrarPedidos(pedidos, o.filtros, o.hoy).filter((p) => esEstadoConEtapa(p.estado) && (p.estado !== 'entregado' || esEntregadoReciente(p, o.hoy, o.zona)));
  const porEtapa = new Map<string, PedidoDeListaDto[]>();
  for (const p of visibles) {
    const etapa = etapaDelPedido(p, activas);
    if (etapa) porEtapa.set(etapa.id, [...(porEtapa.get(etapa.id) ?? []), p]);
  }
  return activas.map((e) => {
    const filas = (porEtapa.get(e.id) ?? []).sort(e.estado === 'entregado' ? masReciente : porUrgencia);
    return { id: e.id, titulo: e.nombre, grupo: ETIQUETA_DE_ESTADO[e.estado], estado: e.estado, resumen: formatearSoles(filas.reduce((s, p) => s + p.totalCentimos, 0)), filas };
  });
}

// --- Mover ---

/**
 * A qué etapas se puede llevar un pedido: las de su mismo estado (menos en la que ya está; un entregado ya no se mueve) y las de
 * los estados a los que el pedido puede pasar. El servidor vuelve a comprobarlo y explica el motivo si rechaza.
 */
export function destinosDeMovimiento(p: Pick<PedidoDeListaDto, 'estado' | 'etapaId'>, etapas: readonly EtapaDePedidoDto[]): EtapaDePedidoDto[] {
  const activas = etapasDelTablero(etapas);
  const actual = etapaDelPedido(p, activas);
  if (!actual || p.estado === 'entregado') return [];
  const permitidos = AVANCES_DE_PEDIDO[p.estado];
  return activas.filter((e) => e.id !== actual.id && (e.estado === p.estado || permitidos.includes(e.estado)));
}

export const puedeMoverAEtapa = (p: Pick<PedidoDeListaDto, 'estado' | 'etapaId'>, destinoId: string, etapas: readonly EtapaDePedidoDto[]): boolean =>
  destinosDeMovimiento(p, etapas).some((e) => e.id === destinoId);

/** Cómo se lee un destino en el menú «Mover a…»: el nombre de la etapa y, si es de otro estado (y no se llama igual), el estado entre paréntesis. */
export function etiquetaDeDestino(destino: Pick<EtapaDePedidoDto, 'nombre' | 'estado'>, estadoActual: EstadoDePedido): string {
  const estado = ETIQUETA_DE_ESTADO[destino.estado];
  return destino.estado === estadoActual || destino.nombre === estado ? destino.nombre : `${destino.nombre} (${estado})`;
}

/** El pedido tal como quedará al llegar a esa etapa: se pinta ya, antes de que el servidor conteste. `ahora` es un instante ISO. */
export function pedidoMovido(p: PedidoDeListaDto, destino: EtapaDePedidoDto, ahora: string): PedidoDeListaDto {
  const entregado = destino.estado === 'entregado';
  return { ...p, estado: destino.estado, etapaId: destino.id, etapaNombre: destino.nombre, entregadoEn: entregado ? (p.entregadoEn ?? ahora) : p.entregadoEn, atrasado: entregado ? false : p.atrasado };
}

// --- Tarjeta ---

/** El plazo de un pedido abierto con su color; en uno entregado, el día en que salió. */
export function plazoDeTarjeta(p: Pick<PedidoDeListaDto, 'estado' | 'entregaEl' | 'entregadoEn'>, hoy: string, zona: string): Plazo {
  if (p.estado !== 'entregado') return plazoDe(p.entregaEl, hoy);
  const dia = diaDeEntrega(p, zona);
  return { texto: dia ? `Entregado el ${formatearDia(dia)}` : 'Entregado', tono: 'neutro' };
}

// --- Responsables ---

export type PersonaDeEquipo = { id: string; nombre: string };

/** Quién es quién: los miembros que la persona puede ver y, además, ella misma (que siempre se conoce). */
export function equipoConMigo(miembros: readonly PersonaDeEquipo[], yo: PersonaDeEquipo | null): PersonaDeEquipo[] {
  return yo && !miembros.some((m) => m.id === yo.id) ? [yo, ...miembros] : [...miembros];
}

export const nombreDeResponsable = (id: string | null, equipo: readonly PersonaDeEquipo[]): string | null => (id === null ? null : (equipo.find((m) => m.id === id)?.nombre ?? null));

/** Las opciones del filtro «Responsable»: todos, sin responsable y cada persona (la propia primero, como «Yo»). */
export function opcionesDeResponsable(equipo: readonly PersonaDeEquipo[], yoId: string | null): Array<{ valor: string; texto: string }> {
  const personas = [...equipo].sort((a, b) => Number(b.id === yoId) - Number(a.id === yoId) || a.nombre.localeCompare(b.nombre, 'es'));
  return [
    { valor: '', texto: 'Todos' },
    { valor: SIN_RESPONSABLE, texto: 'Sin responsable' },
    ...personas.map((m) => ({ valor: m.id, texto: m.id === yoId ? `${m.nombre} (yo)` : m.nombre })),
  ];
}
