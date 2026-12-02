import type { TarjetaDePendiente, UrgenciaDeMiDia } from '@capaz/shared';
import type { Plan } from './maquinas.js';

// «Mi día»: una tarjeta por máquina que hay que atender (parada, atrasada o que toca en estos días). Pura.

export type MaquinaPorAtender = Plan & { id: string; nombre: string; paradaDesde: string | null; motivoParada: string | null };

const corto = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

function aviso(m: MaquinaPorAtender): { urgencia: UrgenciaDeMiDia; detalle: string; fecha: string | null } | null {
  if (m.paradaDesde) return { urgencia: 'atrasado', detalle: `Parada desde el ${corto(m.paradaDesde)}${m.motivoParada ? `: ${m.motivoParada}` : ''}`, fecha: m.paradaDesde };
  const d = m.diasParaElProximo;
  if (d === null || (m.situacion !== 'vencido' && m.situacion !== 'pronto')) return null;
  if (d < 0) return { urgencia: 'atrasado', detalle: `Mantenimiento atrasado ${-d} ${d === -1 ? 'día' : 'días'}`, fecha: m.proximo };
  if (d === 0) return { urgencia: 'hoy', detalle: 'Hoy le toca mantenimiento', fecha: m.proximo };
  if (d === 1) return { urgencia: 'manana', detalle: 'Mañana le toca mantenimiento', fecha: m.proximo };
  return { urgencia: 'pronto', detalle: `Le toca mantenimiento en ${d} días`, fecha: m.proximo };
}

export function tarjetasDeMaquinas(maquinas: readonly MaquinaPorAtender[]): TarjetaDePendiente[] {
  return maquinas.flatMap((m): TarjetaDePendiente[] => {
    const a = aviso(m);
    if (!a) return [];
    return [{ clave: `maquina:${m.id}`, grupo: 'mantenimiento', urgencia: a.urgencia, titulo: m.nombre, detalle: a.detalle, fecha: a.fecha, montoCentimos: null, cliente: null, entidad: { tipo: 'maquina', id: m.id, codigo: m.nombre }, acciones: [], mensaje: null, cobro: null }];
  });
}
