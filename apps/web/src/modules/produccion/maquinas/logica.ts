import type { EntradaDe, MaquinaDeTallerDto } from '@capaz/shared';
import type { TonoDeInsignia } from '../../../shared/ui/insignia.tsx';

// Lógica pura de «Máquinas»: qué decir de cada una y en qué orden.

export const dia = (v: string): string => v.split('-').reverse().join('/');

export type EstadoVisible = { insignia: string; tono: TonoDeInsignia; frase: string };

const dias = (n: number) => `${n} ${n === 1 ? 'día' : 'días'}`;

export function estadoDe(m: Pick<MaquinaDeTallerDto, 'paradaDesde' | 'motivoParada' | 'situacion' | 'proximo' | 'diasParaElProximo'>): EstadoVisible {
  if (m.paradaDesde) return { insignia: 'Parada', tono: 'peligro', frase: `Parada desde el ${dia(m.paradaDesde)}${m.motivoParada ? `: ${m.motivoParada}` : ''}` };
  const d = m.diasParaElProximo;
  if (m.situacion === 'sin_plan' || d === null || !m.proximo) return { insignia: 'Sin aviso', tono: 'neutro', frase: 'No avisa: no dice cada cuánto le toca.' };
  if (m.situacion === 'vencido') return { insignia: 'Atrasado', tono: 'peligro', frase: `Mantenimiento atrasado ${dias(-d)} (tocaba el ${dia(m.proximo)})` };
  if (m.situacion === 'pronto') return { insignia: 'Le toca ya', tono: 'aviso', frase: d === 0 ? 'Hoy le toca mantenimiento' : `Le toca en ${dias(d)} (${dia(m.proximo)})` };
  return { insignia: 'Al día', tono: 'exito', frase: `Le toca el ${dia(m.proximo)}` };
}

const urgencia = (m: MaquinaDeTallerDto): number => (m.paradaDesde ? 0 : { vencido: 1, pronto: 2, al_dia: 3, sin_plan: 4 }[m.situacion]);

/** Primero lo que hay que atender. */
export const ordenarMaquinas = (items: readonly MaquinaDeTallerDto[]): MaquinaDeTallerDto[] =>
  [...items].sort((a, b) => urgencia(a) - urgencia(b) || (a.proximo ?? '9999').localeCompare(b.proximo ?? '9999') || a.nombre.localeCompare(b.nombre));

export const PERIODOS = [
  { valor: '30', texto: 'Cada mes' },
  { valor: '90', texto: 'Cada 3 meses' },
  { valor: '180', texto: 'Cada 6 meses' },
  { valor: '365', texto: 'Cada año' },
  { valor: '0', texto: 'No avisar' },
] as const;

export type FormularioDeMaquina = { nombre: string; detalle: string; cadaDias: string; desdeEl: string };

export const formularioDeMaquina = (m: MaquinaDeTallerDto | null): FormularioDeMaquina =>
  m ? { nombre: m.nombre, detalle: m.detalle ?? '', cadaDias: String(m.cadaDias ?? 0), desdeEl: m.desdeEl } : { nombre: '', detalle: '', cadaDias: '90', desdeEl: '' };

const cada = (f: FormularioDeMaquina): number | null => Number(f.cadaDias) || null;

export const argumentosDeAlta = (f: FormularioDeMaquina): EntradaDe<'produccion_maquina_crear'> => ({
  nombre: f.nombre.trim(),
  detalle: f.detalle.trim() || null,
  cadaDias: cada(f),
  ...(f.desdeEl && { desdeEl: f.desdeEl }),
});

export const argumentosDeCambio = (id: string, f: FormularioDeMaquina): EntradaDe<'produccion_maquina_editar'> => ({ id, ...argumentosDeAlta(f) });
