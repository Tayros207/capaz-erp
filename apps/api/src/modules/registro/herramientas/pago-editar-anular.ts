import { exito, rechazo, type ErrorDeRespuesta } from '@capaz/shared';
import { definirHerramienta, type ContextoDeHerramienta } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { cuentaPuedeAsignarse } from '../domain/cuentas-de-proveedor.js';
import type { EstadoDeDeuda } from '../domain/deuda.js';
import { puedeAnularse, puedeEditarse, type EstadoDePago } from '../domain/pagos-estados.js';
import { cabeEnElSaldo, deudaSePuedePagar } from '../domain/pagos-saldo.js';
import { verCuenta } from '../repositories/cuentas-de-proveedor.repository.js';
import { bloquearDeuda } from '../repositories/deudas.repository.js';
import { leerConfig } from '../repositories/pagos-config.repository.js';
import { anotarEvento } from '../repositories/pagos-eventos.repository.js';
import { bloquearPagos, cambiarPago, comprometidoEnLaDeuda, type CambiosDePago, type PagoCompleto } from '../repositories/pagos.repository.js';
import { MODULO, propietarioDe } from './comun.js';
import { comoCuentaParaPagar, ID_DE_CUENTA_DE_EJEMPLO, ID_DE_PAGO_DE_EJEMPLO, noExisteCuenta, noExistePago, pagoComoDto, sqlAhora, rechazoDePago } from './pagos-comun.js';

// Editar y anular un pago. Editar solo vale en un pago pendiente o rechazado y borra las aprobaciones de la ronda (un rechazado
// vuelve a pendiente); anular solo desde pendiente o aprobado, con motivo. Nada se borra y cada cambio deja su evento.

const ID = { nombre: 'id', queSeAnota: 'Identificador del pago.', ejemplo: ID_DE_PAGO_DE_EJEMPLO };
const AUDITAR = (a: { id: string }, d: { codigo: string; estado: string; montoCentimos: number } | null) => ({
  entidadTipo: 'pago',
  entidadId: a.id,
  resumen: d ? { codigo: d.codigo, estado: d.estado, montoCentimos: d.montoCentimos } : undefined,
});

type Rechazo = { ok: false; error: ErrorDeRespuesta };
type Cambio = { cambios: CambiosDePago; detalle: Record<string, [unknown, unknown]> };
type Edicion = { monto?: number; concepto?: string; venceEn?: string; cuentaDestinoId?: string | null };

/** Comprueba lo que cambia contra la deuda y la cuenta, y arma los cambios con su «antes y después». */
async function planearEdicion(tx: Transaccion, ctx: ContextoDeHerramienta, pago: PagoCompleto, e: Edicion): Promise<({ ok: true } & Cambio) | Rechazo> {
  const cambios: CambiosDePago = {};
  const detalle: Cambio['detalle'] = {};
  if (e.monto !== undefined && e.monto !== pago.montoCentimos) {
    const deuda = await bloquearDeuda(tx, ctx, pago.deudaId, null);
    if (!deuda) return rechazo('no_encontrado', 'No existe la deuda de este pago.');
    const pagable = deudaSePuedePagar({ tipo: deuda.tipo, estado: deuda.estado as EstadoDeDeuda });
    if (!pagable.ok) return rechazoDePago(pagable);
    const regla = cabeEnElSaldo(e.monto, { estado: deuda.estado as EstadoDeDeuda, tipo: deuda.tipo, totalCentimos: deuda.totalCentimos, abonadoCentimos: deuda.abonadoCentimos }, await comprometidoEnLaDeuda(tx, ctx, deuda.id, pago.id));
    if (!regla.ok) return rechazoDePago(regla);
    cambios.montoCentimos = e.monto;
    detalle.montoCentimos = [pago.montoCentimos, e.monto];
  }
  if (e.concepto !== undefined && e.concepto !== pago.concepto) [cambios.concepto, detalle.concepto] = [e.concepto, [pago.concepto, e.concepto]];
  if (e.venceEn !== undefined && e.venceEn !== pago.venceEn) [cambios.venceEn, detalle.venceEn] = [e.venceEn, [pago.venceEn, e.venceEn]];
  if (e.cuentaDestinoId !== undefined && e.cuentaDestinoId !== pago.cuentaDestinoId) {
    if (e.cuentaDestinoId !== null) {
      const fila = await verCuenta(tx, ctx, e.cuentaDestinoId);
      if (!fila) return noExisteCuenta();
      const regla = cuentaPuedeAsignarse(comoCuentaParaPagar(fila), pago.proveedorId, pago.moneda as 'PEN');
      if (!regla.ok) return rechazoDePago(regla);
    }
    cambios.cuentaDestinoId = e.cuentaDestinoId;
    detalle.cuentaDestinoId = [pago.cuentaDestinoId, e.cuentaDestinoId];
  }
  return { ok: true, cambios, detalle };
}

export const pagoEditar = definirHerramienta('pago_editar', {
  modulo: MODULO,
  permiso: 'registro:pagos_programar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Corregir un pago',
    paraQueSirve: 'Cambia el monto, el concepto, el vencimiento o la cuenta de destino de un pago pendiente o rechazado. Al editar se borran las aprobaciones que ya tenía: hay que aprobarlo de nuevo. Un pago rechazado que se edita vuelve a pendiente.',
    cuandoUsarla: 'Cuando un pago se programó con un dato equivocado o quien lo rechazó pidió un cambio.',
    campos: [
      ID,
      { nombre: 'montoCentimos', queSeAnota: 'Nuevo monto en céntimos (opcional).', ejemplo: '40000' },
      { nombre: 'concepto', queSeAnota: 'Nuevo concepto (opcional).', ejemplo: 'Resmas A4 de noviembre' },
      { nombre: 'venceEn', queSeAnota: 'Nuevo día de pago, AAAA-MM-DD (opcional).', ejemplo: '2026-12-22' },
      { nombre: 'cuentaDestinoId', queSeAnota: 'Otra cuenta del proveedor, o null para quitarla (opcional).', ejemplo: ID_DE_CUENTA_DE_EJEMPLO },
    ],
    ejemploTecleado: 'cambiar el pago PAG-2026-0007 a S/ 400 y vence el 22',
    ejemploHablado: 'corrige el pago siete, son cuatrocientos soles',
    erroresComunes: ['Un pago aprobado, en lote, pagado o anulado no se edita: anúlalo y programa otro.', 'El nuevo monto supera lo que queda por pagar de la deuda.', 'Hay que indicar al menos un dato.'],
    relacionadas: ['pago_ver', 'pago_anular', 'pagos_aprobar'],
  },
  auditar: (a, d) => AUDITAR(a, d),
  async ejecutar(a, ctx, tx) {
    const pago = (await bloquearPagos(tx, ctx, [a.id], propietarioDe(ctx))).get(a.id);
    if (!pago) return noExistePago();
    const estado = pago.estado as EstadoDePago;
    const editable = puedeEditarse(estado);
    if (!editable.ok) return rechazoDePago(editable);
    const plan = await planearEdicion(tx, ctx, pago, { monto: a.montoCentimos, concepto: a.concepto, venceEn: a.venceEn, cuentaDestinoId: a.cuentaDestinoId });
    if (!plan.ok) return plan;
    if (Object.keys(plan.cambios).length === 0) return rechazo('conflicto', 'No hay nada que cambiar: los datos son los mismos.');
    const limpio: CambiosDePago = { ...plan.cambios, estado: 'pendiente', aprobadores: [], aprobadoEn: null, rechazadoPor: null, rechazadoEn: null, motivoRechazo: null };
    if (!(await cambiarPago(tx, ctx, pago.id, estado, limpio))) return rechazo('conflicto', 'El pago cambió mientras se editaba: vuelve a intentarlo.');
    await anotarEvento(tx, ctx, { entidad: 'pago', pagoId: pago.id, accion: 'editado', estadoAnterior: estado, estadoNuevo: 'pendiente', datos: { cambios: plan.detalle, aprobacionesBorradas: pago.aprobadores.length } });
    return exito(await pagoComoDto(tx, ctx, pago.id, await leerConfig(tx, ctx)));
  },
});

export const pagoAnular = definirHerramienta('pago_anular', {
  modulo: MODULO,
  permiso: 'registro:pagos_programar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Anular un pago',
    paraQueSirve: 'Deja sin efecto un pago pendiente o aprobado. No se borra: queda anulado con su motivo y su historial, y su monto vuelve a estar disponible en la deuda.',
    cuandoUsarla: 'Cuando el pago ya no va (se anotó dos veces, el proveedor cambió el trato o se pagó por otro medio). Si ya está en un lote o pagado, no se anula desde aquí.',
    campos: [ID, { nombre: 'motivo', queSeAnota: 'Por qué se anula.', ejemplo: 'Estaba repetido' }],
    ejemploTecleado: 'anular el pago PAG-2026-0007 porque estaba repetido',
    ejemploHablado: 'anula el pago siete, lo anotamos dos veces',
    erroresComunes: ['Solo se anula un pago pendiente o aprobado.', 'El pago no existe, es de otra empresa o no lo programaste tú.'],
    relacionadas: ['pago_ver', 'pago_editar', 'pagos_rechazar'],
  },
  auditar: (a, d) => AUDITAR(a, d),
  async ejecutar(a, ctx, tx) {
    const pago = (await bloquearPagos(tx, ctx, [a.id], propietarioDe(ctx))).get(a.id);
    if (!pago) return noExistePago();
    const estado = pago.estado as EstadoDePago;
    const regla = puedeAnularse(estado);
    if (!regla.ok) return rechazoDePago(regla);
    const hecho = await cambiarPago(tx, ctx, pago.id, estado, { estado: 'anulado', aprobadoEn: null, anuladoPor: ctx.usuarioId, anuladoEn: sqlAhora(), motivoAnulacion: a.motivo });
    if (!hecho) return rechazo('conflicto', 'El pago cambió mientras se anulaba: vuelve a intentarlo.');
    await anotarEvento(tx, ctx, { entidad: 'pago', pagoId: pago.id, accion: 'anulado', estadoAnterior: estado, estadoNuevo: 'anulado', motivo: a.motivo, datos: { aprobadores: pago.aprobadores } });
    return exito(await pagoComoDto(tx, ctx, pago.id, await leerConfig(tx, ctx)));
  },
});
