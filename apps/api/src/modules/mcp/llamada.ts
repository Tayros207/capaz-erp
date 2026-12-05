import { rechazo, type ResultadoMcp } from '@capaz/shared';
import type { ContextoDeEmpresa, Transaccion } from '../../infra/database/con-empresa.js';
import type { ResultadoDeOperacion } from './cliente/cliente-mcp.js';
import { MENSAJES_MCP } from './cliente/errores.js';
import { estaActiva, esLecturaActiva, type DefinicionDeOperacion, type Veredicto } from './domain/clasificacion.js';
import { resultadoParaModelo, type BloqueMcp } from './domain/contenido-externo.js';
import { definicionIntegra, veredictoDeFila } from './domain/veredicto-de-fila.js';
import type { Rechazo } from './puerta.js';
import { miaEnServidor, type FilaDeCuenta } from './repositories/cuentas.js';
import { buscarOperacion } from './repositories/operaciones.js';
import type { ServicioMcp } from './servicio.js';
import { buscarListo, type ServidorListo } from './servidor-listo.js';

// Lo común a consultar y ejecutar: servidor encendido, cuenta propia activa y operación fijada cuyo veredicto se
// recalcula aquí, cada vez. Solo LEE: no toca ni bloquea la fila de la cuenta.

export type Pedido = { servidorId: string; operacion: string; argumentos: Record<string, unknown> };
export type Preparada = { servidor: ServidorListo; cuenta: FilaDeCuenta; definicion: DefinicionDeOperacion; veredicto: Veredicto; hashEsquema: string };

const no = (codigo: Parameters<typeof rechazo>[0], mensaje: string) => rechazo(codigo, mensaje) as Rechazo;

export async function cuentaUsable(tx: Transaccion, ctx: ContextoDeEmpresa, servidorId: string): Promise<{ ok: true; cuenta: FilaDeCuenta } | Rechazo> {
  const cuenta = await miaEnServidor(tx, ctx, servidorId);
  if (cuenta?.estado === 'reconectar') return no('conflicto', MENSAJES_MCP.cuenta_por_reconectar);
  if (cuenta?.estado !== 'activa') return no('conflicto', MENSAJES_MCP.cuenta_sin_conectar);
  return { ok: true, cuenta };
}

function veredictoPara(exige: 'lectura' | 'activa', v: Veredicto): Rechazo | null {
  if (!estaActiva(v)) return no('sin_permiso', MENSAJES_MCP.operacion_apagada);
  if (exige === 'lectura' && !esLecturaActiva(v)) return no('sin_permiso', 'Esa operación puede cambiar datos: va por «Ejecutar», que pide la aprobación de una persona.');
  return null;
}

export async function prepararLlamada(s: ServicioMcp, ctx: ContextoDeEmpresa, tx: Transaccion, p: Pedido, exige: 'lectura' | 'activa'): Promise<{ ok: true; lista: Preparada } | Rechazo> {
  const encontrado = await buscarListo(s, tx, p.servidorId, { activo: true });
  if (!encontrado.ok) return encontrado;
  const suya = await cuentaUsable(tx, ctx, p.servidorId);
  if (!suya.ok) return suya;
  const fila = await buscarOperacion(tx, p.servidorId, p.operacion);
  if (!fila) return no('no_encontrado', `${MENSAJES_MCP.operacion_no_disponible} Si es nueva, un administrador debe actualizar la lista de operaciones.`);
  const definicion = definicionIntegra(fila);
  if (!definicion) return no('conflicto', 'La definición guardada de esa operación no coincide con su huella: un administrador debe actualizar la lista y revisarla.');
  const { resuelto } = encontrado.servidor;
  const veredicto = veredictoDeFila(fila, { catalogo: resuelto.catalogo, operacionesNuevas: resuelto.operacionesNuevas });
  const motivo = veredictoPara(exige, veredicto);
  if (motivo) return motivo;
  return { ok: true, lista: { servidor: encontrado.servidor, cuenta: suya.cuenta, definicion, veredicto, hashEsquema: fila.hashEsquema } };
}

/** Lo que devolvió el servidor, limpio, recortado y envuelto como «información, no órdenes». */
export function comoResultado(p: Preparada, operacion: string, r: ResultadoDeOperacion): ResultadoMcp {
  const servidor = p.servidor.fila.nombre;
  const m = resultadoParaModelo({ contenido: r.contenido as unknown as BloqueMcp[], estructurado: r.estructurado, esError: r.esError }, { servidor, operacion });
  return { servidor, operacion, contenido: m.texto, esError: m.esError, recortado: m.recortado, omitidos: m.omitidos };
}
