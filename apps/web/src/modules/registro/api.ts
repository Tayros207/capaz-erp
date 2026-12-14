import type { EntradaDe, ProductoDto } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { llamar, llamarConfirmando } from '../../shared/api/herramientas.ts';
import type { Opcion } from '../../shared/ui/selector-de-registro.tsx';
import { textoDelTrabajo } from './logica-trabajos.ts';

// Llamadas del módulo: todo pasa por herramientas tipadas (`POST /api/v1/herramientas/:nombre`).

export const POR_PAGINA = 25;

export const iniciarRegistro = () => llamar('registro_iniciar', {});
export const listarCuentas = (incluirArchivadas = false) => llamar('cuentas_listar', { incluirArchivadas });
export const listarCategorias = (incluirArchivadas = false) => llamar('categorias_listar', { incluirArchivadas });
export const crearDeudaConAdelanto = (args: EntradaDe<'deuda_crear_con_adelanto'>) => llamar('deuda_crear_con_adelanto', args);
export const emitirConstancia = (deudaId: string, reemitir = false) => llamar('constancia_emitir', { deudaId, ...(reemitir && { reemitir }) });
export const listarConstancias = (deudaId: string) => llamar('constancias_listar', { deudaId });
export const registrarMovimiento = (args: EntradaDe<'movimiento_registrar'>) => llamar('movimiento_registrar', args);
export const transferirEntreCuentas = (args: EntradaDe<'cuentas_transferir'>) => llamar('cuentas_transferir', args);
export const verMovimiento = (id: string) => llamar('movimiento_ver', { id });
export const listarMovimientos = (args: EntradaDe<'movimientos_listar'>) => llamar('movimientos_listar', args);

/** Qué trabajo es cada pedido (por la herramienta de Pedidos, con el permiso de quien mira). Lo que no se pueda leer, no sale. */
export async function buscarTrabajos(ids: readonly string[]): Promise<Map<string, string>> {
  const trabajos = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 100) {
    const grupo = ids.slice(i, i + 100);
    const r = await llamar('pedidos_listar', { ids: grupo, estado: 'todos', limite: grupo.length });
    if (!r.ok || !('datos' in r)) break;
    for (const p of r.datos.items) {
      const texto = textoDelTrabajo(p);
      if (texto) trabajos.set(p.id, texto);
    }
  }
  return trabajos;
}

/** Contactos (clientes y proveedores del núcleo) para el selector de la hoja de alta. */
export async function buscarContactos(texto: string): Promise<Opcion[]> {
  const r = datosOError(await llamar('clientes_buscar', { texto, limite: 8 }));
  return r.items.map((c) => ({ id: c.id, nombre: c.nombre, detalle: c.documentoNumero ?? c.telefono ?? undefined }));
}

/** Productos del catálogo para elegir en una línea (la hoja guarda lo que devuelve para traer unidad y precio al elegir). */
export async function buscarProductosParaLinea(texto: string): Promise<ProductoDto[]> {
  return datosOError(await llamar('productos_buscar', { texto, limite: 8 })).items;
}

export const anularMovimiento = (id: string, motivo: string) =>
  llamarConfirmando('movimiento_anular', { id, motivo }, { titulo: 'Anular movimiento', textoConfirmar: 'Anular', peligroso: true });
export const corregirMovimiento = (args: EntradaDe<'movimiento_corregir'>) =>
  llamarConfirmando('movimiento_corregir', args, { titulo: 'Editar movimiento', textoConfirmar: 'Guardar cambios' });
export const restaurarMovimiento = (id: string) =>
  llamarConfirmando('movimiento_restaurar', { id }, { titulo: 'Restaurar movimiento', textoConfirmar: 'Restaurar' });
export const crearCuenta = (args: EntradaDe<'cuenta_crear'>) => llamar('cuenta_crear', args);
export const editarCuenta = (args: EntradaDe<'cuenta_editar'>) => llamar('cuenta_editar', args);
export const archivarCuenta = (id: string) => llamar('cuenta_archivar', { id });
export const marcarCuentaPrincipal = (id: string) => llamar('cuenta_marcar_principal', { id });
export const crearCategoria = (args: EntradaDe<'categoria_crear'>) => llamar('categoria_crear', args);
export const editarCategoria = (id: string, nombre: string) => llamar('categoria_editar', { id, nombre });
export const archivarCategoria = (id: string) => llamar('categoria_archivar', { id });
export const listarDeudas = (args: EntradaDe<'deudas_listar'>) => llamar('deudas_listar', args);
export const crearDeuda = (args: EntradaDe<'deuda_crear'>) => llamar('deuda_crear', args);
export const verDeuda = (id: string) => llamar('deuda_ver', { id });
export const editarDeuda = (args: EntradaDe<'deuda_editar'>) => llamar('deuda_editar', args);
export const abonarDeuda = (args: EntradaDe<'deuda_abonar'>) => llamar('deuda_abonar', args);
export const anularDeuda = (id: string, motivo: string) =>
  llamarConfirmando('deuda_anular', { id, motivo }, { titulo: 'Anular deuda', textoConfirmar: 'Anular', peligroso: true });
export const anularDeudaConPagos = (id: string, motivo: string) =>
  llamarConfirmando('deuda_anular_con_pagos', { id, motivo }, { titulo: 'Anular todo', textoConfirmar: 'Anular todo', peligroso: true });
/** El pedido del que nació una deuda y cancelarlo, por las herramientas de Pedidos (con los permisos de quien mira). */
export const buscarPedido = (id: string) => llamar('pedidos_listar', { ids: [id], estado: 'todos', limite: 1 });
export const cancelarPedidoDeLaDeuda = (id: string, motivo: string) =>
  llamarConfirmando('pedido_cancelar', { id, motivo }, { titulo: 'Cancelar el pedido', textoConfirmar: 'Cancelar pedido', peligroso: true });
export const copiarPagosFijos = () =>
  llamarConfirmando('deudas_copiar_fijos', {}, { titulo: 'Copiar pagos fijos del mes anterior', textoConfirmar: 'Copiar' });
export const revisarSemana = (fecha?: string) => llamar('semana_revisar', fecha ? { fecha } : {});
export const cerrarSemana = (args: EntradaDe<'semana_cerrar'>) =>
  llamarConfirmando('semana_cerrar', args, { titulo: 'Cerrar la semana', textoConfirmar: 'Cerrar semana' });
export const verCajaDelDia = (fecha: string) => llamar('caja_del_dia', { fecha });
export const verCoberturaDelMes = (mes?: string) => llamar('registro_cobertura_del_mes', mes ? { mes } : {});
export const verResumen = (desde: string, hasta: string) => llamar('registro_resumen', { desde, hasta });

/** Datos del cliente (teléfono y nombre) por la herramienta del núcleo de clientes. */
export const verCliente = (id: string) => llamar('clientes_ver', { id });
