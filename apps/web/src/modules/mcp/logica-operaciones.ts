import { plegarParaBuscar, type OperacionMcp } from '@capaz/shared';
import type { TonoDeInsignia } from '../../shared/ui/insignia.tsx';

// Lógica pura de la revisión de operaciones: cómo se cuenta cada una y qué se puede decidir sobre ella.

export function estadoDeOperacion(o: Pick<OperacionMcp, 'estado' | 'clasificacion'>): { texto: string; tono: TonoDeInsignia } {
  if (o.estado === 'apagada') return { texto: 'Apagada', tono: 'neutro' };
  return o.clasificacion === 'lectura' ? { texto: 'Solo lectura: sin preguntar', tono: 'info' } : { texto: 'Pide aprobación', tono: 'aviso' };
}

const MOTIVOS: Record<OperacionMcp['motivo'], string> = {
  catalogo_confirmado: 'Ya revisada por Capaz.',
  revisada: 'Revisada en tu empresa.',
  sin_confirmar: 'Sin revisar: mientras tanto pide aprobación.',
  sin_clasificar: 'Sin revisar.',
  esquema_cambiado: 'La plataforma la cambió: quedó apagada hasta que la vuelvas a revisar.',
  nombre_invalido: 'No se puede usar: su nombre no es válido.',
  nombre_duplicado: 'No se puede usar: la plataforma publica dos con el mismo nombre.',
  esquema_no_soportado: 'No se puede usar: Capaz no entiende los datos que pide.',
};

export const explicacionDeMotivo = (motivo: OperacionMcp['motivo']): string => MOTIVOS[motivo];

const SIN_REVISAR: ReadonlySet<OperacionMcp['motivo']> = new Set(['sin_confirmar', 'sin_clasificar', 'esquema_cambiado']);
const SIN_ARREGLO: ReadonlySet<OperacionMcp['motivo']> = new Set(['nombre_invalido', 'nombre_duplicado', 'esquema_no_soportado']);

export const sinRevisar = (o: Pick<OperacionMcp, 'motivo'>): boolean => SIN_REVISAR.has(o.motivo);

export const FILTROS_DE_OPERACIONES = [
  { valor: 'todas', texto: 'Todas' },
  { valor: 'sin_revisar', texto: 'Sin revisar' },
  { valor: 'lectura', texto: 'Solo lectura' },
  { valor: 'aprobacion', texto: 'Piden aprobación' },
  { valor: 'apagadas', texto: 'Apagadas' },
] as const;
export type FiltroDeOperaciones = (typeof FILTROS_DE_OPERACIONES)[number]['valor'];

const CUMPLE: Record<FiltroDeOperaciones, (o: OperacionMcp) => boolean> = {
  todas: () => true,
  sin_revisar: sinRevisar,
  lectura: (o) => o.estado === 'activa' && o.clasificacion === 'lectura',
  aprobacion: (o) => o.estado === 'activa' && o.clasificacion === 'escritura',
  apagadas: (o) => o.estado === 'apagada',
};

export function filtrarOperaciones(items: readonly OperacionMcp[], filtro: FiltroDeOperaciones, busqueda: string): OperacionMcp[] {
  const buscado = plegarParaBuscar(busqueda).trim();
  return items.filter((o) => CUMPLE[filtro](o) && (buscado === '' || plegarParaBuscar(`${o.nombre} ${o.resumen ?? ''} ${o.tituloExterno ?? ''}`).includes(buscado)));
}

export type Decision = {
  texto: string;
  clasificacion: OperacionMcp['clasificacion'];
  estado: OperacionMcp['estado'];
  /** Lo que hay que aceptar antes (marcar como lectura quita la aprobación). */
  advertencia?: string;
};

export const TITULO_DE_LECTURA = 'Marcar como solo lectura';

/** Lo que alguien promete al marcar una operación como lectura: no basta con que no cambie nada. */
export const PROMESAS_DE_LECTURA = [
  'No cambia nada: no crea, edita ni borra.',
  'No manda datos a terceros: no envía correos ni mensajes, no comparte ni publica, y no pasa lo que se le escriba a otras páginas o empresas.',
] as const;

function advertenciaDeLectura(o: Pick<OperacionMcp, 'nombre' | 'sugerida'>): string {
  const base = `«${o.nombre}» se usará SIN pedir aprobación. Márcala así solo si leíste su definición y estás seguro de las dos cosas:\n\n${PROMESAS_DE_LECTURA.map((p) => `• ${p}`).join('\n')}`;
  return o.sugerida === 'escritura' ? `Ojo: según nuestra revisión, esta operación cambia cosas.\n\n${base}` : base;
}

/** Los botones de una operación. Lo que no se puede arreglar (nombre o datos inválidos) no ofrece ninguno. */
export function decisionesDe(o: Pick<OperacionMcp, 'nombre' | 'sugerida' | 'estado' | 'clasificacion' | 'motivo'>): Decision[] {
  if (SIN_ARREGLO.has(o.motivo)) return [];
  const lectura: Decision = { texto: TITULO_DE_LECTURA, clasificacion: 'lectura', estado: 'activa', advertencia: advertenciaDeLectura(o) };
  const apagar: Decision = { texto: 'Apagar', clasificacion: 'escritura', estado: 'apagada' };
  if (o.estado === 'apagada') return [{ texto: 'Encender (pedirá aprobación)', clasificacion: 'escritura', estado: 'activa' }, lectura];
  if (o.clasificacion === 'lectura') return [{ texto: 'Que pida aprobación', clasificacion: 'escritura', estado: 'activa' }, apagar];
  const confirmarEscritura: Decision[] = o.motivo === 'revisada' ? [] : [{ texto: 'Revisada: que pida aprobación', clasificacion: 'escritura', estado: 'activa' }];
  return [...confirmarEscritura, lectura, apagar];
}

export type CampoDeEntrada = { nombre: string; tipo: string; obligatorio: boolean; descripcion: string };

const objeto = (x: unknown): Record<string, unknown> => (x !== null && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const TIPOS: Record<string, string> = { string: 'texto', number: 'número', integer: 'número entero', boolean: 'sí o no', array: 'lista', object: 'grupo de datos' };

const tipoDe = (t: unknown): string => {
  const lista = (Array.isArray(t) ? t : [t]).filter((x): x is string => typeof x === 'string' && x !== 'null');
  return lista.map((x) => (Object.hasOwn(TIPOS, x) ? TIPOS[x] : x)).join(' o ') || 'dato';
};

/** Los datos que pide una operación, uno por uno (solo el primer nivel; la definición completa se muestra aparte). */
export function camposDeEntrada(esquema: Record<string, unknown>): CampoDeEntrada[] {
  const obligatorios = new Set(Array.isArray(esquema.required) ? esquema.required : []);
  return Object.entries(objeto(esquema.properties)).map(([nombre, valor]) => {
    const p = objeto(valor);
    return { nombre, tipo: tipoDe(p.type), obligatorio: obligatorios.has(nombre), descripcion: typeof p.description === 'string' ? p.description : '' };
  });
}
