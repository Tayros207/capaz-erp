import type { EntradaDe } from '@capaz/shared';
import { llamar, llamarConfirmando } from '../../shared/api/herramientas.ts';

// Pagos al personal: las pantallas solo hablan con el servidor por herramientas tipadas. Solo dueño y administradores.

export const POR_PAGINA_DE_PAGOS = 25;
export type FiltroDePagos = NonNullable<EntradaDe<'pagos_personal_listar'>['estado']>;

export const verPagosDelPeriodo = () => llamar('pagos_personal_periodo', {});
export const verPago = (id: string) => llamar('pago_personal_ver', { id });
export const listarPagos = (filtros: Omit<EntradaDe<'pagos_personal_listar'>, 'cursor'>, cursor?: string) =>
  llamar('pagos_personal_listar', { limite: POR_PAGINA_DE_PAGOS, ...filtros, ...(cursor && { cursor }) });

export const prepararPago = (args: EntradaDe<'pago_personal_preparar'>) => llamar('pago_personal_preparar', args);
export const pagarPago = (args: EntradaDe<'pago_personal_pagar'>) => llamar('pago_personal_pagar', args);
export const descartarPago = (id: string) => llamar('pago_personal_descartar', { id });
/** Crítica: el servidor devuelve el resumen y la persona confirma antes de anular. */
export const anularPago = (id: string, motivo: string) =>
  llamarConfirmando('pago_personal_anular', { id, motivo }, { titulo: 'Anular pago', textoConfirmar: 'Anular pago', peligroso: true });

export const verAcuerdo = (colaboradorId: string) => llamar('acuerdo_pago_ver', { colaboradorId });
export const fijarAcuerdo = (args: EntradaDe<'acuerdo_pago_fijar'>) => llamar('acuerdo_pago_fijar', args);

export const verAdelantosAnteriores = () => llamar('adelantos_anteriores_ver', {});
/** Crítica: los que se deben quedan por descontar; el resto se da por descontado. */
export const confirmarAdelantosAnteriores = (seDeben: string[]) =>
  llamarConfirmando('adelantos_anteriores_confirmar', { seDeben }, { titulo: 'Confirmar adelantos anteriores', textoConfirmar: 'Confirmar' });
/** Crítica: cierra lo que falta por descontar de un adelanto, sin descontarlo de ningún pago. */
export const saldarAdelanto = (id: string, motivo: string) =>
  llamarConfirmando('adelantos_saldar', { ids: [id], motivo }, { titulo: 'Dar por cerrado el adelanto', textoConfirmar: 'Dar por cerrado' });

// --- Segunda parte: pagar a varios, devoluciones, comprobante y resumen ---

/** Crítica: marca pagados, todo o nada, los pagos de las personas elegidas. */
export const pagarAVarios = (colaboradorIds: string[]) =>
  llamarConfirmando('pagos_personal_pagar_varios', { colaboradorIds }, { titulo: 'Pagar a varios', textoConfirmar: 'Marcar pagados' });

export const ajustarAdelanto = (args: EntradaDe<'adelanto_ajustar'>) => llamar('adelanto_ajustar', args);
export const registrarDevolucion = (args: EntradaDe<'adelanto_devolucion_registrar'>) => llamar('adelanto_devolucion_registrar', args);
export const listarDevoluciones = (adelantoId: string) => llamar('adelanto_devoluciones_listar', { adelantoId });
/** Crítica: el adelanto vuelve a deber ese monto. */
export const anularDevolucion = (id: string, motivo: string) =>
  llamarConfirmando('adelanto_devolucion_anular', { id, motivo }, { titulo: 'Anular devolución', textoConfirmar: 'Anular devolución', peligroso: true });

export const guardarComprobante = (id: string, archivo: EntradaDe<'pago_personal_comprobante_guardar'>['archivo']) => llamar('pago_personal_comprobante_guardar', { id, archivo });
export const verComprobante = (id: string) => llamar('pago_personal_comprobante_ver', { id });
export const verResumenDePagos = (rango: EntradaDe<'pagos_personal_resumen'>) => llamar('pagos_personal_resumen', rango);
