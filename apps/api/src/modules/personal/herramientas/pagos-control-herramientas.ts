import { exito, MAXIMO_DE_PAGOS_DEL_RESUMEN, rechazo } from '@capaz/shared';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { resumirPagos } from '../domain/resumen-de-pagos.js';
import { adelantosEntregadosEntre, devolucionesEntre, guardarComprobante, idsDePagadosEntre, ultimoComprobante } from '../repositories/pagos-control.repository.js';
import { bloquearPago, filaDePago, pagosPorId } from '../repositories/pagos.repository.js';
import { ID_DE_EJEMPLO, MODULO } from './comunes.js';
import { NO_EXISTE_PAGO, aPagoDto, auditarPago, responderPago, sinAccesoAPagos } from './pagos-comunes.js';

// El comprobante pegado a un pago (la captura del Yape o de la transferencia) y el resumen de un período para el
// contador. Solo dueño y administradores. El archivo nunca va a la auditoría ni al asistente.

const ID = { nombre: 'id', queSeAnota: 'Identificador del pago.', ejemplo: ID_DE_EJEMPLO };

export const pagoPersonalComprobanteGuardar = definirHerramienta('pago_personal_comprobante_guardar', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:pagos',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Pegar el comprobante a un pago',
    paraQueSirve: 'Guarda con el pago la foto o el PDF de su comprobante (la captura del Yape, el voucher de la transferencia). Si ya tenía uno, vale el último.',
    cuandoUsarla: 'Después de pagar por Yape, Plin o transferencia, para que quede la prueba junto al pago.',
    campos: [ID, { nombre: 'archivo', queSeAnota: 'Nombre y contenido (PNG, JPEG, WebP o PDF como data:…;base64,…, hasta 150 000 caracteres).', ejemplo: '{"nombre":"yape.jpg","dataUrl":"data:image/jpeg;base64,…"}' }],
    ejemploTecleado: 'adjunta la captura al pago PP-2026-0003',
    ejemploHablado: 'guarda esta foto como comprobante del pago de Rosa',
    erroresComunes: ['Ese pago todavía no se pagó: primero márcalo como pagado.', 'El archivo es demasiado grande.'],
    relacionadas: ['pago_personal_comprobante_ver', 'pago_personal_ver'],
  },
  auditar: (a, d) => ({ ...auditarPago(a, d), entidadId: a.id }),
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    const pago = await bloquearPago(tx, ctx, args.id);
    if (!pago) return rechazo('no_encontrado', NO_EXISTE_PAGO);
    if (pago.estado === 'pendiente') return rechazo('conflicto', 'Ese pago todavía no se pagó: primero márcalo como pagado.');
    if (pago.estado === 'anulado') return rechazo('conflicto', 'Ese pago está anulado.');
    await guardarComprobante(tx, ctx, pago.id, args.archivo);
    return responderPago(tx, ctx, pago.id);
  },
});

export const pagoPersonalComprobanteVer = definirHerramienta('pago_personal_comprobante_ver', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:pagos',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Ver el comprobante de un pago',
    paraQueSirve: 'Trae la foto o el PDF del comprobante pegado a un pago (el último, si se subió más de uno).',
    cuandoUsarla: 'Para revisar o mostrar la prueba de un pago.',
    campos: [ID],
    ejemploTecleado: 'ver el comprobante del pago PP-2026-0003',
    ejemploHablado: 'muéstrame la captura del pago de Rosa',
    erroresComunes: ['No existe ese pago.'],
    relacionadas: ['pago_personal_comprobante_guardar', 'pago_personal_ver'],
  },
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    if (!(await filaDePago(tx, ctx, args.id))) return rechazo('no_encontrado', NO_EXISTE_PAGO);
    const c = await ultimoComprobante(tx, ctx, args.id);
    return exito({ archivo: c && { nombre: c.nombre, dataUrl: c.dataUrl, subidoEn: c.subidoEn.toISOString() } });
  },
});

export const pagosPersonalResumen = definirHerramienta('pagos_personal_resumen', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:pagos',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Resumen de lo pagado al personal',
    paraQueSirve: 'Suma lo pagado al personal entre dos fechas (por fecha de pago): cuánto se entregó, por persona y por medio, los adelantos dados y lo devuelto, y cuánto salió en total. Trae también cada pago, para pasarlo a una hoja de cálculo.',
    cuandoUsarla: 'A fin de mes, para saber cuánto costó el personal o para enviarle el detalle al contador.',
    campos: [
      { nombre: 'desde', queSeAnota: 'Primer día (AAAA-MM-DD).', ejemplo: '2026-12-01' },
      { nombre: 'hasta', queSeAnota: 'Último día; como máximo un año después.', ejemplo: '2026-12-31' },
    ],
    ejemploTecleado: 'cuánto pagué al personal en diciembre',
    ejemploHablado: 'resumen de pagos al personal de este mes',
    erroresComunes: ['El período empieza antes de terminar.', 'El resumen abarca como máximo un año.'],
    relacionadas: ['pagos_personal_listar', 'pagos_personal_periodo'],
  },
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    const ids = await idsDePagadosEntre(tx, ctx, args.desde, args.hasta, MAXIMO_DE_PAGOS_DEL_RESUMEN);
    const pagos = (await pagosPorId(tx, ctx, ids.slice(0, MAXIMO_DE_PAGOS_DEL_RESUMEN))).map(aPagoDto);
    return exito(
      resumirPagos({
        desde: args.desde,
        hasta: args.hasta,
        pagos,
        adelantos: await adelantosEntregadosEntre(tx, ctx, args.desde, args.hasta),
        devoluciones: await devolucionesEntre(tx, ctx, args.desde, args.hasta),
        completo: ids.length <= MAXIMO_DE_PAGOS_DEL_RESUMEN,
      }),
    );
  },
});
