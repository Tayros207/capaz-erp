import { rechazo, type FuenteExterna, type Respuesta } from '@capaz/shared';
import type { HerramientaRegistrada } from '../herramientas/tipos.js';
import { claveDeFuente, esDeServidor, estaFrenado, fuentesCandidatas, MENSAJE_SIN_MARCA, unirFuentes, type FuenteCandidata } from './freno-externo.js';
import type { ContextoDeLlamada, EstadoDelTurno } from './tipos-del-turno.js';

// La MARCA del freno por contenido externo (`freno-externo.ts`). Cuando una herramienta trae algo de fuera, en este orden:
//  1. se frena el turno en memoria: las llamadas que siguen (aun las de la misma ronda) ya la ven;
//  2. se guarda en los metadatos del mensaje (`fuentesExternas`), en su propia transacción: así frena los turnos siguientes, un
//     reintento y cualquier corte posterior;
//  3. recién entonces el contenido llega al modelo. Si no se pudo guardar, NO llega: el modelo recibe un error fijo.

async function conCatalogo(c: ContextoDeLlamada, f: FuenteCandidata): Promise<FuenteExterna> {
  if (!esDeServidor(f.tipo) || f.servidorId === null) return { ...f, catalogo: false };
  try {
    return { ...f, catalogo: (await c.dep.freno?.deCatalogo(f.servidorId)) === true };
  } catch {
    return { ...f, catalogo: false };
  }
}

/** Suma las fuentes al turno (en memoria) y avisa a la pantalla si cambió algo. */
function frenarEnMemoria(c: ContextoDeLlamada, fuentes: readonly FuenteExterna[]): void {
  const antes = JSON.stringify(c.estado.contenidoExterno);
  c.estado.contenidoExterno = unirFuentes([...c.estado.contenidoExterno, ...fuentes]);
  if (JSON.stringify(c.estado.contenidoExterno) !== antes) c.dep.emitir({ type: 'freno', enEsteTurno: true, fuentes: c.estado.contenidoExterno });
}

/** Guarda lo que aún no está guardado. `false` si algo no se pudo guardar. */
async function guardar(c: ContextoDeLlamada, fuentes: readonly FuenteExterna[]): Promise<boolean> {
  for (const f of fuentes) {
    const clave = claveDeFuente(f);
    if (c.estado.fuentesGuardadas.has(clave)) continue;
    try {
      await c.dep.anotar('fuentesExternas', f);
      c.estado.fuentesGuardadas.add(clave);
    } catch {
      return false;
    }
  }
  return true;
}

/** Frena el turno y deja la marca guardada. `false`: la marca no quedó en la base y el contenido NO debe entregarse. */
export async function anotarContenidoExterno(c: ContextoDeLlamada, candidatas: readonly FuenteCandidata[]): Promise<boolean> {
  const fuentes = await Promise.all(candidatas.map((f) => conCatalogo(c, f)));
  frenarEnMemoria(c, fuentes);
  return guardar(c, fuentes);
}

/** Lo que devolvió una herramienta, después de pasar por la marca: tal cual, o un error fijo si la marca no se pudo guardar. */
export async function vigilarContenidoExterno(c: ContextoDeLlamada, h: HerramientaRegistrada, args: unknown, r: Respuesta<unknown>): Promise<Respuesta<unknown>> {
  // Con esta conversación YA frenada, lo suyo (sus borradores, sus fragmentos) ya está contado: no se suma como fuente nueva. Y una
  // consulta que el freno dejó pasar cuenta aunque falle (ver `fuentesCandidatas`).
  const frenada = estaFrenado(c.estado);
  const yaContada = frenada ? (c.entrada.conversacionId ?? null) : null;
  const candidatas = fuentesCandidatas(h, args, r, { frenada, yaContada });
  if (candidatas.length === 0) return r;
  return (await anotarContenidoExterno(c, candidatas)) ? r : rechazo('error_interno', MENSAJE_SIN_MARCA);
}

/** El estado del freno al empezar un turno: lo que ya leyó la conversación, que ya está guardado. */
export function frenoInicial(previo: readonly FuenteExterna[] | undefined): Pick<EstadoDelTurno, 'contenidoExterno' | 'fuentesGuardadas'> {
  const lista = [...(previo ?? [])];
  return { contenidoExterno: unirFuentes(lista), fuentesGuardadas: new Set(lista.map(claveDeFuente)) };
}
