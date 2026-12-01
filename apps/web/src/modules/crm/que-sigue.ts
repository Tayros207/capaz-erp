import type { OportunidadDto } from '@capaz/shared';
import type { TonoDePaso } from '../../shared/ui/siguiente-paso.tsx';

// Qué le toca a una venta que todavía no se cierra, en palabras de todos los días. Lógica pura.

/** Con estos días sin anotar nada, la venta se está enfriando. */
export const DIAS_PARA_ENFRIARSE = 7;

export const diasSinMoverse = (ultima: string, ahora: Date): number => Math.max(0, Math.floor((ahora.getTime() - Date.parse(ultima)) / 86_400_000));

type Venta = Pick<OportunidadDto, 'estado' | 'actividadesPendientes' | 'ultimaActividadEn' | 'clienteNombre' | 'motivoPerdida'>;

export function queSigueDeVenta(o: Venta, ahora: Date): { tono: TonoDePaso; titulo: string; texto: string } {
  if (o.estado === 'ganada') return { tono: 'exito', titulo: '¡Aceptó!', texto: 'Anota el pedido para controlar la entrega y el cobro.' };
  if (o.estado === 'perdida') return { tono: 'neutro', titulo: 'No se concretó', texto: o.motivoPerdida ? `Motivo: ${o.motivoPerdida}` : 'Puedes reabrirla si vuelve a preguntar.' };
  if (o.actividadesPendientes > 0) {
    const n = o.actividadesPendientes;
    return { tono: 'accion', titulo: n === 1 ? 'Tienes 1 cosa por hacer' : `Tienes ${n} cosas por hacer`, texto: 'Están abajo. Márcalas cuando las hagas. Si ya aceptó o dijo que no, ciérrala.' };
  }
  const d = diasSinMoverse(o.ultimaActividadEn, ahora);
  const hace = d >= DIAS_PARA_ENFRIARSE ? `Hace ${d} días que nadie la toca` : `¿Cuándo le vuelves a hablar a ${o.clienteNombre}?`;
  return { tono: d >= DIAS_PARA_ENFRIARSE ? 'peligro' : 'aviso', titulo: hace, texto: 'Anota el siguiente contacto para que te salga en «Mi día», o escríbele ahora.' };
}

export const mensajeDeSeguimiento = (o: Pick<OportunidadDto, 'clienteNombre' | 'titulo'>): string =>
  `Hola ${o.clienteNombre}, te escribo por «${o.titulo}». ¿Pudiste revisarlo? Quedo atento para ayudarte.`;
