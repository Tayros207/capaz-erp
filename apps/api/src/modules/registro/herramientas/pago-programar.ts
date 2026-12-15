import { exito, rechazo, sumarDias, DIAS_DE_TOLERANCIA_DE_DUPLICADO, MONEDA_DE_LAS_DEUDAS, type Aviso, type ErrorDeRespuesta } from '@capaz/shared';
import { hoyDeLaEmpresa, type HoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { definirHerramienta, type ContextoDeHerramienta } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { codigoDeDeuda, codigoDePago } from '../domain/codigos.js';
import { cuentaPuedeAsignarse } from '../domain/cuentas-de-proveedor.js';
import { validarVencimiento, type EstadoDeDeuda } from '../domain/deuda.js';
import { posiblesDuplicados } from '../domain/pagos-duplicados.js';
import { formatearMonto } from '../domain/pagos-limites.js';
import { cabeEnElSaldo, deudaSePuedePagar, disponibleParaProgramar } from '../domain/pagos-saldo.js';
import { verCuenta, verProveedor } from '../repositories/cuentas-de-proveedor.repository.js';
import { bloquearDeuda, type Deuda } from '../repositories/deudas.repository.js';
import { leerConfig } from '../repositories/pagos-config.repository.js';
import { anotarEvento } from '../repositories/pagos-eventos.repository.js';
import { comprometidoEnLaDeuda, crearPago, pagosParecidos } from '../repositories/pagos.repository.js';
import { ID_DE_EJEMPLO, MODULO, propietarioDe } from './comun.js';
import { crearDeudaYEmitir } from './deudas-comun.js';
import { comoCuentaParaPagar, ID_DE_CUENTA_DE_EJEMPLO, ID_DE_PROVEEDOR_DE_EJEMPLO, noExisteCuenta, pagoComoDto, rechazoDePago } from './pagos-comun.js';

// Programar un pago a un proveedor (D1): una orden de pago sobre una deuda `por_pagar`. Si no hay deuda, se crea en la misma
// operación con las funciones de siempre, así que hay una sola deuda y un solo saldo. No mueve dinero: eso ocurre al marcarlo pagado.

type Args = { deudaId?: string; proveedorId?: string; concepto?: string; montoCentimos?: number; venceEn?: string; cuentaDestinoId?: string; confirmarDuplicado: boolean };
type Rechazo = { ok: false; error: ErrorDeRespuesta };
type ConDeuda = { ok: true; deuda: Deuda; creada: boolean };

const DEUDA_PAGADA_POR_COMPLETO = 'Esa deuda ya tiene programado todo lo que falta por pagar.';

/** La deuda por pagar que se paga, bloqueada. Sin `deudaId`, la crea (con su correlativo y su evento) dentro de la misma transacción. */
async function tomarDeuda(tx: Transaccion, ctx: ContextoDeHerramienta, a: Args, hoy: HoyDeLaEmpresa): Promise<ConDeuda | Rechazo> {
  if (a.deudaId) {
    const d = await bloquearDeuda(tx, ctx, a.deudaId, propietarioDe(ctx));
    return d ? { ok: true, deuda: d, creada: false } : rechazo('no_encontrado', 'No existe esa deuda.');
  }
  const proveedor = await verProveedor(tx, ctx, a.proveedorId!);
  if (!proveedor) return rechazo('no_encontrado', 'No existe ese proveedor.');
  if (!proveedor.activo) return rechazo('conflicto', 'Ese proveedor está archivado o fusionado con otro.');
  const vence = validarVencimiento(hoy.dia, a.venceEn);
  if (!vence.ok) return rechazoDePago(vence);
  const creada = await crearDeudaYEmitir(tx, ctx, hoy, {
    tipo: 'por_pagar', contactoId: proveedor.id, concepto: a.concepto!, totalCentimos: a.montoCentimos!, fecha: hoy.dia, venceEn: a.venceEn ?? null, sucursalId: null, notas: null, origenTipo: null, origenId: null,
  });
  const d = creada ? await bloquearDeuda(tx, ctx, creada.id, null) : null;
  if (!d) throw new Error('La deuda recién creada no se pudo tomar.');
  return { ok: true, deuda: d, creada: true };
}

type Plan = { ok: true; montoCentimos: number; venceEn: string; concepto: string };

/** El monto (por defecto, todo lo disponible), el vencimiento y el concepto del pago, comprobados contra la deuda. */
async function planear(tx: Transaccion, ctx: ContextoDeHerramienta, a: Args, deuda: Deuda, hoy: HoyDeLaEmpresa): Promise<Plan | Rechazo> {
  const pagable = deudaSePuedePagar({ tipo: deuda.tipo, estado: deuda.estado as EstadoDeDeuda });
  if (!pagable.ok) return rechazoDePago(pagable);
  const comprometido = await comprometidoEnLaDeuda(tx, ctx, deuda.id);
  const monto = a.montoCentimos ?? disponibleParaProgramar(deuda.totalCentimos, deuda.abonadoCentimos, comprometido);
  if (monto === 0) return rechazo('conflicto', DEUDA_PAGADA_POR_COMPLETO);
  const saldo = cabeEnElSaldo(monto, { estado: deuda.estado as EstadoDeDeuda, tipo: deuda.tipo, totalCentimos: deuda.totalCentimos, abonadoCentimos: deuda.abonadoCentimos }, comprometido);
  if (!saldo.ok) return rechazoDePago(saldo);
  return { ok: true, montoCentimos: monto, venceEn: a.venceEn ?? deuda.venceEn ?? hoy.dia, concepto: a.concepto ?? deuda.concepto };
}

/** Rechazo con las candidatas si ya hay un pago igual (mismo proveedor y monto, vencimiento a ±3 días) y no se confirmó. */
async function avisarDuplicados(tx: Transaccion, ctx: ContextoDeHerramienta, proveedorId: string, plan: Plan): Promise<Rechazo | null> {
  const cerca = await pagosParecidos(tx, ctx, { proveedorId, montoCentimos: plan.montoCentimos, desde: sumarDias(plan.venceEn, -DIAS_DE_TOLERANCIA_DE_DUPLICADO), hasta: sumarDias(plan.venceEn, DIAS_DE_TOLERANCIA_DE_DUPLICADO) });
  const iguales = posiblesDuplicados({ proveedorId, montoCentimos: plan.montoCentimos, venceEn: plan.venceEn }, cerca);
  if (iguales.length === 0) return null;
  return rechazo(
    'conflicto',
    `Ya hay ${iguales.length === 1 ? 'un pago igual' : `${iguales.length} pagos iguales`} a este proveedor, por el mismo monto y con vencimiento cercano. Si es otro pago, confírmalo con «confirmarDuplicado: true».`,
    iguales.map((x) => ({ id: x.id, nombre: codigoDePago(x.anio, x.numero), detalle: `${x.estado}, vence ${x.venceEn}` })),
  );
}

export const pagoProgramar = definirHerramienta('pago_programar', {
  modulo: MODULO,
  permiso: 'registro:pagos_programar',
  criticidad: 'normal',
  idempotente: true,
  ayuda: {
    titulo: 'Programar un pago a un proveedor',
    paraQueSirve: 'Deja un pago a un proveedor listo para aprobar, sobre una deuda por pagar. Sin indicar el monto, se programa todo lo que falta de la deuda. Si todavía no hay deuda, se crea al mismo tiempo. No mueve dinero: una persona paga en el banco y después se marca pagado. Avisa si ya hay un pago igual (mismo proveedor, monto y vencimiento cercano).',
    cuandoUsarla: 'Cuando hay que pagarle a un proveedor y quieres que pase por aprobación: una compra a crédito, una factura recibida o un servicio.',
    campos: [
      { nombre: 'deudaId', queSeAnota: 'La deuda por pagar que se paga. O bien proveedorId, concepto y monto para crearla.', ejemplo: ID_DE_EJEMPLO },
      { nombre: 'proveedorId', queSeAnota: 'Solo si no hay deuda: el proveedor al que se le debe.', ejemplo: ID_DE_PROVEEDOR_DE_EJEMPLO },
      { nombre: 'concepto', queSeAnota: 'Por qué se paga (obligatorio si se crea la deuda).', ejemplo: 'Resmas A4 de noviembre' },
      { nombre: 'montoCentimos', queSeAnota: 'Monto en céntimos; sin indicar, todo lo que queda por pagar de la deuda.', ejemplo: '45000' },
      { nombre: 'venceEn', queSeAnota: 'Día en que debe pagarse (AAAA-MM-DD); sin indicar, el vencimiento de la deuda u hoy.', ejemplo: '2026-12-20' },
      { nombre: 'cuentaDestinoId', queSeAnota: 'La cuenta del proveedor a la que se paga (opcional hasta aprobar; debe estar verificada para aprobar).', ejemplo: ID_DE_CUENTA_DE_EJEMPLO },
      { nombre: 'confirmarDuplicado', queSeAnota: 'true para seguir aunque haya un pago parecido.', ejemplo: 'false' },
    ],
    ejemploTecleado: 'programar el pago de la deuda CXP-2026-0012 para el 20 de diciembre',
    ejemploHablado: 'programa el pago a Papelera Lima por cuatrocientos cincuenta soles para el veinte',
    erroresComunes: ['El pago supera lo que queda por pagar de la deuda (menos lo ya programado en otros pagos).', 'Ya hay un pago parecido: confírmalo con confirmarDuplicado.', 'La cuenta es de otro proveedor, de otra moneda o está inactiva.', 'Esa deuda no es por pagar o ya está pagada o anulada.'],
    relacionadas: ['pagos_aprobar', 'pago_editar', 'pago_anular', 'cuentas_proveedor_listar', 'deuda_crear'],
  },
  auditar: (_a, d) => ({ entidadTipo: 'pago', entidadId: d?.pago.id, resumen: d ? { codigo: d.pago.codigo, montoCentimos: d.pago.montoCentimos, estado: d.pago.estado, deudaCreada: d.deudaCreada } : undefined }),
  async ejecutar(a, ctx, tx) {
    const hoy = await hoyDeLaEmpresa(tx);
    const tomada = await tomarDeuda(tx, ctx, a, hoy);
    if (!tomada.ok) return tomada;
    const plan = await planear(tx, ctx, a, tomada.deuda, hoy);
    if (!plan.ok) return plan;
    if (a.cuentaDestinoId) {
      const fila = await verCuenta(tx, ctx, a.cuentaDestinoId);
      if (!fila) return noExisteCuenta();
      const regla = cuentaPuedeAsignarse(comoCuentaParaPagar(fila), tomada.deuda.contactoId, MONEDA_DE_LAS_DEUDAS);
      if (!regla.ok) return rechazoDePago(regla);
    }
    const duplicado = a.confirmarDuplicado ? null : await avisarDuplicados(tx, ctx, tomada.deuda.contactoId, plan);
    if (duplicado) return duplicado;
    const id = await crearPago(tx, ctx, hoy.anio, { deudaId: tomada.deuda.id, cuentaDestinoId: a.cuentaDestinoId ?? null, montoCentimos: plan.montoCentimos, moneda: MONEDA_DE_LAS_DEUDAS, concepto: plan.concepto, venceEn: plan.venceEn });
    await anotarEvento(tx, ctx, { entidad: 'pago', pagoId: id, accion: 'programado', estadoNuevo: 'pendiente', datos: { montoCentimos: plan.montoCentimos, deudaId: tomada.deuda.id, deudaCodigo: codigoDeDeuda('por_pagar', tomada.deuda.anio, tomada.deuda.numero), deudaCreada: tomada.creada, cuentaDestinoId: a.cuentaDestinoId ?? null, duplicadoConfirmado: a.confirmarDuplicado } });
    const config = await leerConfig(tx, ctx);
    const pago = await pagoComoDto(tx, ctx, id, config);
    const limite = config.limites[MONEDA_DE_LAS_DEUDAS].maxPorPagoCentimos;
    const avisos: Aviso[] =
      plan.montoCentimos > limite
        ? [{ codigo: 'supera_el_maximo_por_pago', nivel: 'comercial', mensaje: `El pago (${formatearMonto(MONEDA_DE_LAS_DEUDAS, plan.montoCentimos)}) supera el máximo por pago (${formatearMonto(MONEDA_DE_LAS_DEUDAS, limite)}): no se podrá aprobar hasta dividirlo o subir el límite.` }]
        : [];
    return exito({ pago, deudaCreada: tomada.creada }, { avisos });
  },
});
