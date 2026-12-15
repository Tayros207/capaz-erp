import type { ApunteDto, EntradaDe } from '@capaz/shared';
import { clienteDeConsultas } from '../../shared/api/cliente-de-consultas.ts';
import { confirmar } from '../../shared/ui/confirmar.ts';
import { notificar } from '../../shared/ui/notificar.ts';
import { archivarApunteGuardado, crearApunteNuevo, editarApunteGuardado, marcarApunte, moverApunteDeSitio, pasarApuntesAManana, type ApuntesCargados } from './api-apuntes.ts';
import { aplicarMovimiento, type Movimiento } from './logica-orden.ts';

// Lo que escribe el tablero de trabajo. Cada acción avisa si el servidor la rechaza y vuelve a pedir lo que se ve. El movimiento
// de una tarjeta se pinta antes de que el servidor conteste y vuelve a su sitio si lo rechaza.

/** Raíz de las consultas de la agenda (el calendario del mes y el tablero de trabajo). */
export const CLAVE_AGENDA = ['agenda'] as const;
export const CLAVE_APUNTES = [...CLAVE_AGENDA, 'apuntes'] as const;

export const refrescarAgenda = () => clienteDeConsultas.invalidateQueries({ queryKey: CLAVE_AGENDA });

type Respuesta<T> = { ok: true; datos: T } | { ok: false; mensaje: string };

async function resolver<T>(llamada: Promise<{ ok: boolean } & Record<string, unknown>>): Promise<Respuesta<T>> {
  const r = await llamada;
  if (r.ok && 'datos' in r) return { ok: true, datos: r.datos as T };
  const mensaje = typeof r.error === 'object' && r.error !== null && 'mensaje' in r.error ? String((r.error as { mensaje: unknown }).mensaje) : 'No se pudo completar.';
  return { ok: false, mensaje };
}

/** Anota un apunte con solo el título (una línea y Enter). Devuelve si se creó. */
export async function anotar(titulo: string, dia: string | null, responsableId?: string): Promise<boolean> {
  const r = await resolver<ApunteDto>(crearApunteNuevo({ titulo, ...(dia && { dia }), ...(responsableId && { responsableId }) }));
  if (!r.ok) notificar(r.mensaje, 'error');
  await refrescarAgenda();
  return r.ok;
}

/** Marca o desmarca como hecho con un toque. */
export async function alternarHecho(a: Pick<ApunteDto, 'id' | 'hecho'>): Promise<void> {
  const r = await resolver<ApunteDto>(marcarApunte(a.id, !a.hecho));
  if (!r.ok) notificar(r.mensaje, 'error');
  await refrescarAgenda();
}

function cambiarEnCache(id: string, m: Movimiento): void {
  clienteDeConsultas.setQueriesData<ApuntesCargados>({ queryKey: CLAVE_APUNTES }, (d) => d && { ...d, items: aplicarMovimiento(d.items, id, m) });
}

/** Lleva un apunte a otro día (`dia: null` = sin fecha) o a otro lugar del día. Devuelve si se aplicó. */
export async function moverApunte(id: string, m: Movimiento): Promise<boolean> {
  await clienteDeConsultas.cancelQueries({ queryKey: CLAVE_APUNTES });
  const antes = clienteDeConsultas.getQueriesData<ApuntesCargados>({ queryKey: CLAVE_APUNTES });
  cambiarEnCache(id, m);
  const r = await resolver<ApunteDto>(moverApunteDeSitio({ id, ...m }));
  if (!r.ok) {
    for (const [clave, datos] of antes) clienteDeConsultas.setQueryData(clave, datos);
    notificar(r.mensaje, 'error');
  }
  await refrescarAgenda();
  return r.ok;
}

/** Guarda los cambios de la hoja (datos y, si cambió, el día). Devuelve el mensaje de error o `null` si salió bien. */
export async function guardarApunte(cambios: EntradaDe<'apunte_editar'> | null, id: string, dia: string | null | undefined): Promise<string | null> {
  if (cambios) {
    const r = await resolver<ApunteDto>(editarApunteGuardado(cambios));
    if (!r.ok) return r.mensaje;
  }
  if (dia !== undefined) {
    const r = await resolver<ApunteDto>(moverApunteDeSitio({ id, dia }));
    if (!r.ok) { await refrescarAgenda(); return r.mensaje; }
  }
  await refrescarAgenda();
  return null;
}

/** Archiva tras confirmar: no se borra, queda en el historial. Devuelve si se archivó. */
export async function archivarApunte(a: Pick<ApunteDto, 'id' | 'titulo'>): Promise<boolean> {
  const acepto = await confirmar('Archivar apunte', `«${a.titulo}» dejará de verse en el tablero. No se borra: queda en el historial.`, { textoConfirmar: 'Archivar', peligroso: true });
  if (!acepto) return false;
  const r = await resolver<ApunteDto>(archivarApunteGuardado(a.id));
  if (!r.ok) notificar(r.mensaje, 'error');
  else notificar('Apunte archivado.', 'exito');
  await refrescarAgenda();
  return r.ok;
}

/** «Pasar lo no terminado a mañana»: pregunta y, al aceptar, dice cuántos pasaron. */
export async function pasarLoNoTerminadoAManana(soloMios: boolean): Promise<void> {
  const quienes = soloMios ? 'Tus apuntes' : 'Los apuntes de la empresa';
  const acepto = await confirmar('Pasar a mañana', `${quienes} de hoy y los atrasados que no están hechos pasarán a mañana. Las entregas, cobros y pagos no se mueven.`, { textoConfirmar: 'Pasar a mañana' });
  if (!acepto) return;
  const r = await resolver<{ dia: string; movidos: number }>(pasarApuntesAManana(soloMios));
  if (!r.ok) notificar(r.mensaje, 'error');
  else notificar(textoDeMovidos(r.datos.movidos), 'exito');
  await refrescarAgenda();
}

/** «Pasaron 3 apuntes a mañana.» */
export const textoDeMovidos = (n: number): string => (n === 0 ? 'No había apuntes por pasar.' : n === 1 ? 'Pasó 1 apunte a mañana.' : `Pasaron ${n} apuntes a mañana.`);
