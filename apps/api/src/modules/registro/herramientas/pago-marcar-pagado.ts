import { exito, MONEDA_DE_LAS_DEUDAS, rechazo, type ArgsDe, type ErrorDeRespuesta } from '@capaz/shared';
import { hoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { definirHerramienta, type ContextoDeHerramienta } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { codigoDeLote, codigoDePago } from '../domain/codigos.js';
import { aplicarAbono, type EstadoDeDeuda } from '../domain/deuda.js';
import { fechaDeMovimiento } from '../domain/movimiento.js';
import { revisarArchivoDeComprobante } from '../domain/pagos-comprobantes.js';
import type { EstadoDePago } from '../domain/pagos-estados.js';
import { puedeMarcarsePagado, type EstadoDeLote } from '../domain/pagos-lotes.js';
import { deudaSePuedePagar } from '../domain/pagos-saldo.js';
import { asegurarCatalogos } from '../repositories/catalogos.repository.js';
import { bloquearDeuda, verDeuda, type Deuda } from '../repositories/deudas.repository.js';
import type { Cuenta } from '../repositories/cuentas.repository.js';
import { bloquearLote, type LoteCompleto } from '../repositories/lotes-de-pago.repository.js';
import { leerConfig, type ConfigDePagos } from '../repositories/pagos-config.repository.js';
import { insertarComprobante } from '../repositories/pagos-comprobantes.repository.js';
import { anotarEvento } from '../repositories/pagos-eventos.repository.js';
import { bloquearPagos, cambiarPago, verPago, type PagoCompleto } from '../repositories/pagos.repository.js';
import { ID_DE_EJEMPLO, MODULO, propietarioDe, rechazoDe } from './comun.js';
import { registrarAbono } from './deudas-comun.js';
import { resolverCuenta } from './guardar-movimiento.js';
import { loteComoDto, noExisteLote, ponerAlDiaElLote } from './lotes-comun.js';
import { codigoDeLaDeuda } from './mapeo.js';
import { ID_DE_PAGO_DE_EJEMPLO, noExistePago, pagoComoDto, rechazoDePago, sqlAhora } from './pagos-comun.js';

// Marcar un pago como pagado (§5.6, D2). Mueve dinero: pasa por `registrarAbono`, el mismo camino de `deuda_abonar`, así que el
// abono baja el saldo de la deuda, nace el movimiento en Dinero y el pago nunca supera lo que falta por pagar. Quien lo marca
// anota el número de operación del banco, el archivo del comprobante o ambos. Si con él ya no queda nada por pagar en el lote,
// el lote se cierra. El orden de bloqueo es lote → pago → deuda.

type Rechazo = { ok: false; error: ErrorDeRespuesta };
type Preparado = {
  ok: true;
  lote: LoteCompleto;
  pago: PagoCompleto;
  deuda: Deuda;
  abono: Extract<ReturnType<typeof aplicarAbono>, { ok: true }>;
  fecha: { ok: true; fecha: string };
  anio: number;
  caja: { ok: true; cuenta: Cuenta };
  config: ConfigDePagos;
  codigo: string;
  codigoLote: string;
};

/** Toma los bloqueos (lote → pago → deuda) y comprueba todas las reglas, sin escribir nada. */
async function prepararElPago(tx: Transaccion, ctx: ContextoDeHerramienta, a: ArgsDe<'pago_marcar_pagado'>): Promise<Preparado | Rechazo> {
  const previo = await verPago(tx, ctx, a.id, propietarioDe(ctx));
  if (!previo) return noExistePago();
  if (!previo.loteId) return rechazo('conflicto', `${codigoDePago(previo.anio, previo.numero)} no está en un lote: solo se marca pagado un pago de un lote.`);
  // Primero el lote, después el pago y al final la deuda: todas las operaciones de lote toman los bloqueos en este orden.
  const lote = await bloquearLote(tx, ctx, previo.loteId, propietarioDe(ctx));
  if (!lote) return noExisteLote();
  const pago = (await bloquearPagos(tx, ctx, [a.id], propietarioDe(ctx))).get(a.id);
  if (!pago) return noExistePago();
  const codigo = codigoDePago(pago.anio, pago.numero);
  const config = await leerConfig(tx, ctx);
  const regla = puedeMarcarsePagado({
    lote: { id: lote.id, estado: lote.estado as EstadoDeLote },
    pago: { codigo, estado: pago.estado as EstadoDePago, loteId: pago.loteId, aprobadores: pago.aprobadores },
    pagador: ctx.usuarioId,
    unSoloUsuario: config.unSoloUsuario,
  });
  if (!regla.ok) return rechazoDePago(regla);
  if (pago.moneda !== MONEDA_DE_LAS_DEUDAS) return rechazo('conflicto', `Las deudas de Dinero son en ${MONEDA_DE_LAS_DEUDAS}: un pago en ${pago.moneda} no puede abonarlas.`);
  if (a.archivo) {
    const archivo = revisarArchivoDeComprobante(a.archivo.dataUrl);
    if (!archivo.ok) return rechazoDePago(archivo);
  }
  const deuda = await bloquearDeuda(tx, ctx, pago.deudaId, null);
  if (!deuda) return rechazo('no_encontrado', 'No existe la deuda de este pago.');
  const saldo = { estado: deuda.estado as EstadoDeDeuda, totalCentimos: deuda.totalCentimos, abonadoCentimos: deuda.abonadoCentimos };
  const pagable = deudaSePuedePagar({ tipo: deuda.tipo, estado: saldo.estado });
  if (!pagable.ok) return rechazoDePago(pagable);
  const abono = aplicarAbono(saldo, pago.montoCentimos);
  if (!abono.ok) return rechazoDe(abono);
  const hoy = await hoyDeLaEmpresa(tx);
  const fecha = fechaDeMovimiento(a.fecha, hoy.dia);
  if (!fecha.ok) return rechazoDe(fecha);
  const caja = await resolverCuenta(tx, ctx, a.cuentaId ?? lote.cuentaId ?? undefined);
  if (!caja.ok) return caja;
  return { ok: true, lote, pago, deuda, abono, fecha, anio: hoy.anio, caja, config, codigo, codigoLote: codigoDeLote(lote.anio, lote.numero) };
}

export const pagoMarcarPagado = definirHerramienta('pago_marcar_pagado', {
  modulo: MODULO,
  permiso: 'registro:pagos_ejecutar',
  criticidad: 'normal',
  idempotente: true,
  mueveDinero: true,
  ayuda: {
    titulo: 'Marcar un pago como pagado',
    paraQueSirve: 'Registra que un pago de un lote ya se pagó en el banco: baja el saldo de la deuda con un abono, crea el movimiento de dinero en la cuenta elegida y guarda el número de operación o el comprobante. Cuando todos los pagos del lote están pagados, el lote se cierra. No puede superar lo que falta por pagar de la deuda. Quien aprobó el pago no lo marca pagado (salvo el modo de un solo usuario).',
    cuandoUsarla: 'Después de pagar en el banco, uno por uno, con el número de operación o la foto del comprobante a la mano.',
    campos: [
      { nombre: 'id', queSeAnota: 'Identificador del pago que está en un lote.', ejemplo: ID_DE_PAGO_DE_EJEMPLO },
      { nombre: 'numeroDeOperacion', queSeAnota: 'Número de operación del banco, hasta 60 caracteres (este o el archivo es obligatorio).', ejemplo: '00458712' },
      { nombre: 'archivo', queSeAnota: 'El comprobante como { nombre, dataUrl }: PNG, JPEG, WebP o PDF en data:…;base64,… de hasta 150 000 caracteres.', ejemplo: '{"nombre":"voucher.png","dataUrl":"data:image/png;base64,iVBORw0..."}' },
      { nombre: 'fecha', queSeAnota: 'Día en que se pagó (AAAA-MM-DD); no puede ser futuro. Sin indicar: hoy.', ejemplo: '2026-12-15' },
      { nombre: 'cuentaId', queSeAnota: 'La cuenta de Dinero de la que salió el dinero (opcional: la del lote o la principal).', ejemplo: ID_DE_EJEMPLO },
      { nombre: 'medioDePago', queSeAnota: 'efectivo, transferencia (por defecto), yape, plin, tarjeta u otro.', ejemplo: 'transferencia' },
    ],
    ejemploTecleado: 'marcar el pago PAG-2026-0007 como pagado con la operación 00458712',
    ejemploHablado: 'ya pagué a Papelera Lima, la operación es cero cero cuatro cinco ocho siete uno dos',
    erroresComunes: ['Falta el número de operación o el archivo del comprobante.', 'El pago no está en un lote o el lote ya está cerrado o anulado.', 'El pago supera lo que queda por pagar de la deuda (alguien la abonó por otro lado).', 'Quien aprobó el pago no puede marcarlo pagado.', 'La fecha no puede ser futura.', 'El archivo no es PNG, JPEG, WebP o PDF, o pasa de 150 000 caracteres.'],
    relacionadas: ['lote_ver', 'pago_marcar_fallido', 'pago_comprobante_subir', 'deuda_ver'],
  },
  auditar: (a, d) => ({
    entidadTipo: 'pago',
    entidadId: a.id,
    resumen: d ? { codigo: d.pago.codigo, lote: d.lote.codigo, movimiento: d.movimientoId, montoCentimos: d.pago.montoCentimos, deudaSaldoCentimos: d.deuda.saldoCentimos } : undefined,
  }),
  async ejecutar(a, ctx, tx) {
    await asegurarCatalogos(tx, ctx);
    const prep = await prepararElPago(tx, ctx, a);
    if (!prep.ok) return prep;
    const { lote, pago, deuda, abono, fecha, anio, caja, config, codigo, codigoLote } = prep;
    const operacion = a.numeroDeOperacion ? ` · Operación ${a.numeroDeOperacion}` : '';
    const r = await registrarAbono(tx, ctx, {
      anio,
      deuda,
      abono,
      montoCentimos: pago.montoCentimos,
      fecha: fecha.fecha,
      cuenta: caja.cuenta,
      medioDePago: a.medioDePago,
      descripcion: `Pago ${codigo} (${codigoLote}) de ${codigoDeLaDeuda(deuda)}${operacion}`,
      origen: 'modulo',
    });
    if (!(await cambiarPago(tx, ctx, pago.id, 'en_lote', { estado: 'pagado', movimientoId: r.movimiento.id, pagadoPor: ctx.usuarioId, pagadoEn: sqlAhora() }))) {
      return rechazo('conflicto', 'El pago cambió mientras se marcaba como pagado: vuelve a intentarlo.');
    }
    const comprobanteId = await insertarComprobante(tx, ctx, { pagoId: pago.id, tipo: 'comprobante', numeroDeOperacion: a.numeroDeOperacion ?? null, archivo: a.archivo ?? null });
    await anotarEvento(tx, ctx, {
      entidad: 'pago',
      pagoId: pago.id,
      loteId: lote.id,
      accion: 'pagado',
      estadoAnterior: 'en_lote',
      estadoNuevo: 'pagado',
      datos: { lote: codigoLote, movimientoId: r.movimiento.id, montoCentimos: pago.montoCentimos, fecha: fecha.fecha, cuentaId: caja.cuenta.id, medioDePago: a.medioDePago, numeroDeOperacion: a.numeroDeOperacion ?? null, conArchivo: a.archivo !== undefined, comprobanteId },
    });
    await ponerAlDiaElLote(tx, ctx, lote.id);
    const final = await verDeuda(tx, ctx, deuda.id, null);
    if (!final) throw new Error('La deuda abonada no se pudo leer.');
    return exito(
      {
        pago: await pagoComoDto(tx, ctx, pago.id, config),
        lote: await loteComoDto(tx, ctx, lote.id),
        deuda: { id: final.id, codigo: codigoDeLaDeuda(final), saldoCentimos: final.totalCentimos - final.abonadoCentimos, estado: final.estado as EstadoDeDeuda },
        movimientoId: r.movimiento.id,
        comprobanteId,
      },
      { avisos: r.avisos },
    );
  },
});
