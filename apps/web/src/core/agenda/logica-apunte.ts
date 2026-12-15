import {
  MAXIMO_DE_DETALLE_DE_APUNTE, MAXIMO_DE_ETIQUETA_DE_APUNTE, MAXIMO_DE_PASOS_DE_APUNTE, MAXIMO_DE_PASO_DE_APUNTE, MAXIMO_DE_TITULO_DE_APUNTE,
  type ApunteDto, type EnlaceDeApunte, type EntradaDe, type EventoDeApunteDto, type PasoDeApunte,
} from '@capaz/shared';

// La hoja de edición de un apunte: formulario, validación, qué cambió y cómo se lee su historial. Lógica pura.

export { MAXIMO_DE_DETALLE_DE_APUNTE, MAXIMO_DE_ETIQUETA_DE_APUNTE, MAXIMO_DE_PASOS_DE_APUNTE, MAXIMO_DE_PASO_DE_APUNTE, MAXIMO_DE_TITULO_DE_APUNTE };

export type FormularioDeApunte = {
  titulo: string;
  detalle: string;
  responsableId: string;
  etiqueta: string;
  /** `''` = sin fecha. */
  dia: string;
  pasos: PasoDeApunte[];
  enlace: EnlaceDeApunte | null;
};
export type ErroresDeApunte = Partial<Record<'titulo' | 'detalle' | 'etiqueta' | 'dia' | 'pasos', string>>;

export const formularioDesdeApunte = (a: ApunteDto): FormularioDeApunte => ({
  titulo: a.titulo, detalle: a.detalle ?? '', responsableId: a.responsableId ?? '', etiqueta: a.etiqueta ?? '', dia: a.dia ?? '', pasos: a.pasos.map((p) => ({ ...p })), enlace: a.enlace,
});

export function validarApunte(f: FormularioDeApunte): ErroresDeApunte {
  const e: ErroresDeApunte = {};
  if (!f.titulo.trim()) e.titulo = 'Escribe qué hay que hacer.';
  else if (f.titulo.trim().length > MAXIMO_DE_TITULO_DE_APUNTE) e.titulo = `Admite hasta ${MAXIMO_DE_TITULO_DE_APUNTE} letras.`;
  if (f.detalle.trim().length > MAXIMO_DE_DETALLE_DE_APUNTE) e.detalle = `Admite hasta ${MAXIMO_DE_DETALLE_DE_APUNTE} letras.`;
  if (f.etiqueta.trim().length > MAXIMO_DE_ETIQUETA_DE_APUNTE) e.etiqueta = `Admite hasta ${MAXIMO_DE_ETIQUETA_DE_APUNTE} letras.`;
  if (f.dia !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(f.dia)) e.dia = 'Elige un día completo.';
  if (f.pasos.length > MAXIMO_DE_PASOS_DE_APUNTE) e.pasos = `Admite hasta ${MAXIMO_DE_PASOS_DE_APUNTE} pasos.`;
  else if (f.pasos.some((p) => p.texto.trim().length > MAXIMO_DE_PASO_DE_APUNTE)) e.pasos = `Cada paso admite hasta ${MAXIMO_DE_PASO_DE_APUNTE} letras.`;
  return e;
}

/** Los pasos sin los que quedaron en blanco (se ignoran al guardar), con el texto recortado. */
export const pasosLimpios = (pasos: readonly PasoDeApunte[]): PasoDeApunte[] => pasos.map((p) => ({ texto: p.texto.trim(), hecho: p.hecho })).filter((p) => p.texto !== '');

const mismosPasos = (a: readonly PasoDeApunte[], b: readonly PasoDeApunte[]): boolean => a.length === b.length && a.every((p, i) => p.texto === b[i]!.texto && p.hecho === b[i]!.hecho);
const mismoEnlace = (a: EnlaceDeApunte | null, b: EnlaceDeApunte | null): boolean => (a === null || b === null ? a === b : a.tipo === b.tipo && a.id === b.id);

/** Solo lo que cambió respecto al apunte guardado (`null` quita); `null` si no cambió nada. El día va aparte (`cambioDeDia`). */
export function argumentosDeEdicion(a: ApunteDto, f: FormularioDeApunte): EntradaDe<'apunte_editar'> | null {
  const args: EntradaDe<'apunte_editar'> = { id: a.id };
  if (f.titulo.trim() !== a.titulo) args.titulo = f.titulo.trim();
  if ((f.detalle.trim() || null) !== a.detalle) args.detalle = f.detalle.trim() || null;
  if ((f.responsableId || null) !== a.responsableId) args.responsableId = f.responsableId || null;
  if ((f.etiqueta.trim() || null) !== a.etiqueta) args.etiqueta = f.etiqueta.trim() || null;
  const pasos = pasosLimpios(f.pasos);
  if (!mismosPasos(pasos, a.pasos)) args.pasos = pasos;
  if (!mismoEnlace(f.enlace, a.enlace)) args.enlace = f.enlace;
  return Object.keys(args).length > 1 ? args : null;
}

/** El día nuevo si cambió (`null` = sin fecha); `undefined` si sigue igual. */
export function cambioDeDia(a: Pick<ApunteDto, 'dia'>, f: Pick<FormularioDeApunte, 'dia'>): string | null | undefined {
  const nuevo = f.dia || null;
  return nuevo === a.dia ? undefined : nuevo;
}

// --- Pasos ---

export const agregarPaso = (pasos: readonly PasoDeApunte[]): PasoDeApunte[] => (pasos.length >= MAXIMO_DE_PASOS_DE_APUNTE ? [...pasos] : [...pasos, { texto: '', hecho: false }]);
export const quitarPaso = (pasos: readonly PasoDeApunte[], i: number): PasoDeApunte[] => pasos.filter((_, j) => j !== i);
export const cambiarPaso = (pasos: readonly PasoDeApunte[], i: number, cambio: Partial<PasoDeApunte>): PasoDeApunte[] => pasos.map((p, j) => (j === i ? { ...p, ...cambio } : p));

/** «2 de 5 pasos» o vacío si no tiene. */
export function resumenDePasos(pasos: readonly PasoDeApunte[]): string {
  if (pasos.length === 0) return '';
  return `${pasos.filter((p) => p.hecho).length} de ${pasos.length} ${pasos.length === 1 ? 'paso' : 'pasos'}`;
}

// --- Enlace ---

export const ETIQUETA_DE_ENLACE: Readonly<Record<EnlaceDeApunte['tipo'], string>> = { pedido: 'Pedido', cliente: 'Cliente', deuda: 'Deuda', pago: 'Pago' };

/** La pantalla a la que lleva el enlace; `null` si no hay una a la que ir todavía (los pagos). */
export function rutaDeEnlace(e: EnlaceDeApunte): string | null {
  const id = encodeURIComponent(e.id);
  switch (e.tipo) {
    case 'pedido': return `/m/ordenes/${id}`;
    case 'cliente': return `/clientes/${id}`;
    case 'deuda': return `/m/registro/deudas/${id}`;
    case 'pago': return null;
  }
}

// --- Historial ---

const dia = (d: string | null): string => (d ? `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : 'sin fecha');

export function textoDeEventoDeApunte(e: Pick<EventoDeApunteDto, 'accion' | 'diaAnterior' | 'diaNuevo'>): string {
  switch (e.accion) {
    case 'creado': return e.diaNuevo ? `Se anotó para el ${dia(e.diaNuevo)}` : 'Se anotó sin fecha';
    case 'editado': return 'Se cambió el apunte';
    case 'movido': return `Pasó de ${dia(e.diaAnterior)} a ${dia(e.diaNuevo)}`;
    case 'hecho': return 'Se marcó como hecho';
    case 'reabierto': return 'Se volvió a abrir';
    case 'archivado': return 'Se archivó';
  }
}
