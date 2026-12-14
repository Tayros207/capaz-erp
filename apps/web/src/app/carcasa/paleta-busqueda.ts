import { datosOError } from '../../shared/api/consultas.ts';
import { llamar } from '../../shared/api/herramientas.ts';

// Lo que la paleta busca en los datos (clientes y, para quien entra a Pedidos, sus trabajos) y cómo se ve una fila.

export const CLASE_ITEM =
  'flex min-h-10 cursor-pointer items-center gap-3 rounded-control px-3 text-sm text-texto data-[selected=true]:bg-superficie-alta data-[selected=true]:text-texto';
export const CLASE_GRUPO = '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-texto-suave';

export type ClienteEncontrado = { id: string; nombre: string; documentoNumero: string | null; telefono: string | null };
export type PedidoEncontrado = { id: string; codigo: string; cliente: string; trabajo: string };

export async function buscarClientes(texto: string): Promise<ClienteEncontrado[]> {
  if (texto.length < 2) return [];
  const r = datosOError(await llamar('clientes_buscar', { texto, limite: 6 }));
  return r.items.map((c) => ({ id: c.id, nombre: c.nombre, documentoNumero: c.documentoNumero, telefono: c.telefono }));
}

/** El núcleo no importa módulos: pide los pedidos por el nombre de la herramienta, como la agenda. */
export async function buscarPedidos(texto: string): Promise<PedidoEncontrado[]> {
  if (texto.length < 3) return [];
  const r = datosOError(await llamar('pedidos_listar', { estado: 'todos', texto: texto.slice(0, 80), limite: 5 }));
  return r.items.map((p) => ({ id: p.id, codigo: p.codigo, cliente: p.clienteNombre, trabajo: p.trabajo?.descripcion ?? '' }));
}
