import { ESTADOS_CON_ETAPA_DE_PEDIDO, MAXIMO_DE_ETAPAS_ACTIVAS, MAXIMO_DE_NOMBRE_DE_ETAPA, type EstadoConEtapaDePedido, type EtapaDePedidoDto } from '@capaz/shared';
import { ETIQUETA_DE_ESTADO } from './logica.ts';
import { etapasDelTablero } from './logica-produccion.ts';

// Lógica pura de «Ajustes de etapas»: las etapas por estado, qué se puede archivar, adónde pasan los pedidos y cómo se reordena.

export { MAXIMO_DE_ETAPAS_ACTIVAS, MAXIMO_DE_NOMBRE_DE_ETAPA };

export type GrupoDeEtapas = { estado: EstadoConEtapaDePedido; titulo: string; descripcion: string; etapas: EtapaDePedidoDto[] };

const DESCRIPCION: Readonly<Record<EstadoConEtapaDePedido, string>> = {
  confirmado: 'Pedidos aceptados que todavía no empezaron.',
  en_proceso: 'Los pasos del trabajo: por ejemplo diseño, prueba de color, impresión y acabado.',
  listo: 'Trabajos terminados que esperan al cliente.',
  entregado: 'Lo que ya se entregó. En el tablero se ven los de los últimos 7 días.',
};

/** Las etapas activas agrupadas por estado, en el orden del tablero; todos los estados salen aunque no tengan etapas. */
export function agruparEtapas(etapas: readonly EtapaDePedidoDto[]): GrupoDeEtapas[] {
  const activas = etapasDelTablero(etapas);
  return ESTADOS_CON_ETAPA_DE_PEDIDO.map((estado) => ({ estado, titulo: ETIQUETA_DE_ESTADO[estado], descripcion: DESCRIPCION[estado], etapas: activas.filter((e) => e.estado === estado) }));
}

export const hayLugarParaOtraEtapa = (etapas: readonly EtapaDePedidoDto[]): boolean => etapas.filter((e) => e.activa).length < MAXIMO_DE_ETAPAS_ACTIVAS;

/** Nunca se archiva la única etapa de un estado: sus pedidos se quedarían sin columna. */
export const sePuedeArchivar = (grupo: Pick<GrupoDeEtapas, 'etapas'>): boolean => grupo.etapas.length > 1;

/** La etapa a la que pasan los pedidos de la que se archiva: la primera que queda de su estado. */
export const destinoAlArchivar = (etapa: Pick<EtapaDePedidoDto, 'id'>, grupo: Pick<GrupoDeEtapas, 'etapas'>): EtapaDePedidoDto | null =>
  grupo.etapas.find((e) => e.id !== etapa.id) ?? null;

export function textoParaArchivar(etapa: Pick<EtapaDePedidoDto, 'id' | 'nombre'>, grupo: Pick<GrupoDeEtapas, 'etapas'>): string {
  const destino = destinoAlArchivar(etapa, grupo);
  const a = destino ? `Los pedidos que estén en «${etapa.nombre}» pasarán a «${destino.nombre}».` : 'Los pedidos que estén en ella pasarán a otra etapa del mismo estado.';
  return `${a} Todo queda en el historial de cada pedido. La etapa ya no se ofrece, pero no se pierde nada.`;
}

/** El aviso al terminar de archivar, con cuántos pedidos pasaron y adónde. */
export function avisoDeArchivada(r: { etapa: Pick<EtapaDePedidoDto, 'nombre'>; destino: Pick<EtapaDePedidoDto, 'nombre'>; pedidosMovidos: number }): string {
  const n = r.pedidosMovidos;
  if (n === 0) return `Etapa «${r.etapa.nombre}» archivada. No había pedidos en ella.`;
  return `Etapa «${r.etapa.nombre}» archivada. ${n === 1 ? '1 pedido pasó' : `${n} pedidos pasaron`} a «${r.destino.nombre}».`;
}

/** El lugar nuevo de una etapa al subirla o bajarla un paso dentro de su estado; `null` si ya está en el extremo. */
export function lugarAlMover(grupo: Pick<GrupoDeEtapas, 'etapas'>, id: string, sentido: 'subir' | 'bajar'): number | null {
  const i = grupo.etapas.findIndex((e) => e.id === id);
  if (i < 0) return null;
  const nuevo = sentido === 'subir' ? i - 1 : i + 1;
  return nuevo < 0 || nuevo >= grupo.etapas.length ? null : nuevo;
}

const igual = (a: string, b: string): boolean => a.trim().toLocaleLowerCase('es') === b.trim().toLocaleLowerCase('es');

/** El error del nombre, o `undefined` si sirve. No se repite dentro del mismo estado (salvo la propia etapa al renombrarla). */
export function validarNombreDeEtapa(nombre: string, grupo: Pick<GrupoDeEtapas, 'etapas' | 'titulo'>, id?: string): string | undefined {
  const t = nombre.trim();
  if (!t) return 'Escribe el nombre de la etapa.';
  if (t.length > MAXIMO_DE_NOMBRE_DE_ETAPA) return `El nombre admite hasta ${MAXIMO_DE_NOMBRE_DE_ETAPA} letras.`;
  if (grupo.etapas.some((e) => e.id !== id && igual(e.nombre, t))) return `Ya hay una etapa «${t}» en «${grupo.titulo}».`;
  return undefined;
}
