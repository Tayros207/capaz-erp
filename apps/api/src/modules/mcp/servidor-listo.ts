import { rechazo } from '@capaz/shared';
import type { Transaccion } from '../../infra/database/con-empresa.js';
import { resolverServidor, type PoliticaDeNuevas, type ServidorResuelto } from './domain/catalogo.js';
import { comoRechazo } from './fallos.js';
import type { Rechazo } from './puerta.js';
import { buscarServidor, type FilaDeServidor } from './repositories/servidores.js';
import type { ServicioMcp } from './servicio.js';

// De la fila de un servidor a lo que vale para hablar con él: la URL y los hosts del CÓDIGO si es de catálogo, y el
// emisor OAuth que le corresponde (el del catálogo o el que el administrador aprobó).

export type ServidorListo = { fila: FilaDeServidor; resuelto: ServidorResuelto; emisor: string | null };

export const noExisteServidor = () => rechazo('no_encontrado', 'No existe ese servidor.') as Rechazo;

export function listo(s: ServicioMcp, fila: FilaDeServidor): ServidorListo {
  const resuelto = resolverServidor({ catalogo: fila.catalogo, url: fila.url, operacionesNuevas: fila.operacionesNuevas as PoliticaDeNuevas }, s.permitirLocales);
  return { fila, resuelto, emisor: resuelto.catalogo?.emisor ?? fila.emisor };
}

/** `activo`: exige que el servidor siga encendido (se comprueba en CADA llamada que sale). */
export async function buscarListo(s: ServicioMcp, tx: Transaccion, id: string, o: { activo: boolean }): Promise<{ ok: true; servidor: ServidorListo } | Rechazo> {
  const fila = await buscarServidor(tx, id);
  if (!fila) return noExisteServidor();
  if (o.activo && fila.estado !== 'activo') return rechazo('conflicto', 'Ese servidor está apagado en tu empresa.') as Rechazo;
  try {
    return { ok: true, servidor: listo(s, fila) };
  } catch (error) {
    return comoRechazo(error);
  }
}
