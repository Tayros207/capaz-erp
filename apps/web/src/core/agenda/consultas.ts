import type { Yo } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { llamar } from '../../shared/api/herramientas.ts';
import { accesoA } from '../../shared/sesion/acceso.ts';
import { diaAnterior, repartir, type Evento } from './logica.ts';

// Cada área aporta sus fechas por el nombre de su herramienta (el núcleo no importa módulos). Quien no entra a un
// área no la consulta. `hayMas`: alguna lista venía recortada.

const TOPE = 100;
/** Lo que un área tiene pendiente, con fecha: de cualquier día (se reparte después). */
type Aporte = { eventos: Evento[]; hayMas: boolean };
const NADA: Aporte = { eventos: [], hayMas: false };

/** Los pedidos abiertos entre dos días, o hasta uno (lo atrasado, que no incluye borradores). */
async function entregas(filtro: { entregaDesde?: string; entregaHasta: string }, conBorradores: boolean): Promise<Aporte> {
  const r = datosOError(await llamar('pedidos_listar', { estado: 'abiertos', ...filtro, limite: TOPE }));
  return {
    hayMas: r.siguiente !== null,
    eventos: r.items.flatMap((p) => (p.entregaEl && (conBorradores || p.estado !== 'borrador') ? [{ id: p.id, dia: p.entregaEl, clase: 'entrega' as const, titulo: `Entregar a ${p.clienteNombre}`, detalle: p.codigo, ruta: `/m/ordenes/${p.id}`, montoCentimos: p.totalCentimos, responsableId: p.responsableId }] : [])),
  };
}

/** Las del mes más las atrasadas, sin repetir. */
async function todasLasEntregas(desde: string, hasta: string, hoy: string): Promise<Aporte> {
  const [delMes, atrasadas] = [await entregas({ entregaDesde: desde, entregaHasta: hasta }, true), await entregas({ entregaHasta: diaAnterior(hoy) }, false)];
  const vistas = new Set(delMes.eventos.map((e) => e.id));
  return { hayMas: delMes.hayMas || atrasadas.hayMas, eventos: [...delMes.eventos, ...atrasadas.eventos.filter((e) => !vistas.has(e.id))] };
}

async function deudas(tipo: 'por_cobrar' | 'por_pagar'): Promise<Aporte> {
  const r = datosOError(await llamar('deudas_listar', { tipo, estado: 'abiertas', limite: TOPE }));
  const cobrar = tipo === 'por_cobrar';
  return {
    hayMas: r.siguiente !== null,
    eventos: r.items.flatMap((d) => (d.venceEn ? [{ id: d.id, dia: d.venceEn, clase: cobrar ? ('cobro' as const) : ('pago' as const), titulo: `${cobrar ? 'Cobrar a' : 'Pagar a'} ${d.contactoNombre}`, detalle: d.concepto, ruta: `/m/registro/deudas/${d.id}`, montoCentimos: d.saldoCentimos }] : [])),
  };
}

async function llamadas(): Promise<Aporte> {
  const r = datosOError(await llamar('actividades_listar', { estado: 'pendientes', limite: TOPE }));
  return {
    hayMas: r.siguiente !== null,
    eventos: r.items.flatMap((a) => (a.venceEl ? [{ id: a.id, dia: a.venceEl, clase: 'llamada' as const, titulo: a.asunto, detalle: a.oportunidadTitulo, ruta: `/m/crm/oportunidades/${a.oportunidadId}`, montoCentimos: null }] : [])),
  };
}

/** Las áreas que esta persona puede ver. */
export const areasDeLaAgenda = (yo: Yo) => ({ ordenes: accesoA(yo, 'ordenes') !== null, registro: accesoA(yo, 'registro') !== null, crm: accesoA(yo, 'crm') !== null });

export type DatosDeAgenda = { eventos: Evento[]; atrasados: Evento[]; hayMas: boolean; sinCargar: string[] };

/** Lo de esas áreas entre dos días, y lo atrasado antes de hoy. Si una falla, las demás se muestran y se dice cuál faltó. */
export async function cargarAgenda(areas: ReturnType<typeof areasDeLaAgenda>, desde: string, hasta: string, hoy: string): Promise<DatosDeAgenda> {
  const fuentes: Array<[string, Promise<Aporte>]> = [
    ['las entregas', areas.ordenes ? todasLasEntregas(desde, hasta, hoy) : Promise.resolve(NADA)],
    ['los cobros', areas.registro ? deudas('por_cobrar') : Promise.resolve(NADA)],
    ['los pagos', areas.registro ? deudas('por_pagar') : Promise.resolve(NADA)],
    ['las llamadas', areas.crm ? llamadas() : Promise.resolve(NADA)],
  ];
  const resultados = await Promise.allSettled(fuentes.map(([, p]) => p));
  const buenos = resultados.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  return {
    ...repartir(buenos.flatMap((a) => a.eventos), desde, hasta, hoy),
    hayMas: buenos.some((a) => a.hayMas),
    sinCargar: resultados.flatMap((r, i) => (r.status === 'rejected' ? [fuentes[i]![0]] : [])),
  };
}
