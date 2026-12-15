import type { EntradaDe } from '@capaz/shared';
import { llamar, llamarConfirmando } from '../../../shared/api/herramientas.ts';

// Llamadas de los pagos a proveedores: todo pasa por herramientas tipadas (`POST /api/v1/herramientas/:nombre`). Las críticas
// piden primero el resumen al servidor y recién ejecutan cuando la persona lo confirma (`llamarConfirmando`).

export const POR_PAGINA_DE_PAGOS = 25;

// ---- Pagos ----
export const listarPagos = (args: EntradaDe<'pagos_listar'>) => llamar('pagos_listar', args);
export const verPago = (id: string) => llamar('pago_ver', { id });
export const programarPago = (args: EntradaDe<'pago_programar'>) => llamar('pago_programar', args);
export const editarPago = (args: EntradaDe<'pago_editar'>) => llamar('pago_editar', args);
export const anularPago = (id: string, motivo: string) => llamar('pago_anular', { id, motivo });
export const aprobarPagos = (ids: string[]) =>
  llamarConfirmando('pagos_aprobar', { ids }, { titulo: ids.length === 1 ? 'Aprobar el pago' : `Aprobar ${ids.length} pagos`, textoConfirmar: 'Aprobar' });
export const rechazarPagos = (ids: string[], motivo: string) => llamar('pagos_rechazar', { ids, motivo });
export const verComprobantes = (pagoId: string, incluirArchivo: boolean) => llamar('pago_comprobantes_ver', { pagoId, incluirArchivo });
export const subirComprobante = (args: EntradaDe<'pago_comprobante_subir'>) => llamar('pago_comprobante_subir', args);

// ---- Lotes ----
export const listarLotes = (args: EntradaDe<'lotes_listar'>) => llamar('lotes_listar', args);
export const verLote = (id: string) => llamar('lote_ver', { id });
export const armarLote = (args: EntradaDe<'lote_armar'>) => llamar('lote_armar', args);
export const sacarPagoDelLote = (loteId: string, pagoId: string, motivo: string) => llamar('lote_sacar_pago', { loteId, pagoId, motivo });
export const anularLote = (id: string, motivo: string) => llamar('lote_anular', { id, motivo });
/** Crítica y solo desde la pantalla: devuelve el CSV y la vista imprimible con los números de cuenta completos (no se guarda en la caché). */
export const exportarLote = (id: string) =>
  llamarConfirmando('lote_exportar', { id }, { titulo: 'Exportar el lote', textoConfirmar: 'Exportar' });
/** Mueve dinero: lleva su `Idempotency-Key` (la pone `llamar`), así un reintento por mala red no paga dos veces. */
export const marcarPagado = (args: EntradaDe<'pago_marcar_pagado'>) => llamar('pago_marcar_pagado', args);
export const marcarFallido = (id: string, motivo: string) => llamar('pago_marcar_fallido', { id, motivo });

// ---- Cuentas de proveedor ----
export const listarCuentasDeProveedor = (args: EntradaDe<'cuentas_proveedor_listar'>) => llamar('cuentas_proveedor_listar', args);
export const guardarCuentaDeProveedor = (args: EntradaDe<'cuenta_proveedor_guardar'>) =>
  llamarConfirmando('cuenta_proveedor_guardar', args, { titulo: 'Guardar la cuenta del proveedor', textoConfirmar: 'Guardar cuenta' });
export const verificarCuentaDeProveedor = (id: string) =>
  llamarConfirmando('cuenta_proveedor_verificar', { id }, { titulo: 'Verificar la cuenta', textoConfirmar: 'Verificar' });
export const desactivarCuentaDeProveedor = (id: string, motivo: string) => llamar('cuenta_proveedor_desactivar', { id, motivo });
/** Deja un hecho en el historial cada vez. El número no se guarda en la caché: solo vive mientras se mira. */
export const verNumeroDeCuenta = (id: string) => llamar('cuenta_proveedor_ver_numero', { id });

// ---- Resumen, historial y ajustes ----
export const verResumenDePagos = (args: EntradaDe<'pagos_resumen'>) => llamar('pagos_resumen', args);
export const verHistorialDePagos = (args: EntradaDe<'pagos_historial'>) => llamar('pagos_historial', args);
export const verConfigDePagos = () => llamar('pagos_config_ver', {});
export const cambiarConfigDePagos = (args: EntradaDe<'pagos_config_cambiar'>) =>
  llamarConfirmando('pagos_config_cambiar', args, { titulo: 'Cambiar los ajustes de pagos', textoConfirmar: 'Guardar cambios' });
