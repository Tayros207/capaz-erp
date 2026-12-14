import { EVENTOS, formatearSoles, type CargaDe, type NombreDeHerramienta } from '@capaz/shared';
import { and, eq, inArray, like } from 'drizzle-orm';
import { proponerBorrador, reproponerBorradores, retirarBorradores } from '../../core/borradores/proponer.js';
import type { Consumidor } from '../../core/eventos/tipos.js';
import { cuadraConElTrabajo, cuentasDeTrabajos } from '../../core/trabajos/cuenta-del-trabajo.js';
import { borradores } from '../../db/esquema/core-automatizaciones.js';
import type { Transaccion } from '../../infra/database/con-empresa.js';
import { notasConAviso } from './domain/cancelacion-de-pedido.js';
import { deudaVivaPorOrigen, type Deuda } from './repositories/deudas.repository.js';

// Consumidores de las órdenes de producción (taller). Como todos (R5): solo leen lo suyo y PROPONEN; el dinero lo confirma
// una persona en la bandeja.

/** El tipo de origen de la cuenta de una orden: la deuda nace con la orden, por su total, con el adelanto en el mismo gesto. */
const ORIGEN = 'produccion';

type Contexto = Parameters<Consumidor['manejar']>[1];
type Corregida = CargaDe<'produccion.orden_corregida'>;
type CuentaNueva = { id: string; codigo: string; clienteId: string; concepto: string; totalCentimos: number; adelantoCentimos: number; entregaEl: string | null };

const resumenDeOrdenNueva = (codigo: string, total: number, adelanto: number): string => {
  if (adelanto === 0) return `Cobrar ${formatearSoles(total)} por la orden ${codigo}`;
  if (adelanto === total) return `Anotar la orden ${codigo} como pagada: ${formatearSoles(total)} cobrados`;
  return `Cobrar ${formatearSoles(total)} por la orden ${codigo}, con adelanto de ${formatearSoles(adelanto)} (falta ${formatearSoles(total - adelanto)})`;
};

/**
 * La propuesta de la cuenta de una orden. Con adelanto, la deuda y el adelanto nacen en un solo gesto; pagada del todo al
 * encargarla nace igual como deuda, con su pago anotado, para que se le pueda dar constancia.
 */
function propuestaDeCuenta(o: CuentaNueva) {
  const adelantoCentimos = Math.min(o.adelantoCentimos, o.totalCentimos);
  // Sin nada por cobrar no hay vencimiento: con él, aprobar la propuesta después de la entrega se rechazaría.
  const venceEn = adelantoCentimos < o.totalCentimos ? (o.entregaEl ?? undefined) : undefined;
  const base = { tipo: 'por_cobrar', contactoId: o.clienteId, concepto: o.concepto, totalCentimos: o.totalCentimos, venceEn, origenTipo: ORIGEN, origenId: o.id };
  const herramienta: NombreDeHerramienta = adelantoCentimos > 0 ? 'deuda_crear_con_adelanto' : 'deuda_crear';
  return {
    herramienta,
    args: adelantoCentimos > 0 ? { ...base, adelantoCentimos, origen: 'modulo' } : base,
    resumen: resumenDeOrdenNueva(o.codigo, o.totalCentimos, adelantoCentimos),
  };
}

const proponerCuenta = (tx: Transaccion, ordenId: string, p: ReturnType<typeof propuestaDeCuenta>) =>
  proponerBorrador(tx, { ...p, origen: 'modulo', origenRef: `${ORIGEN}:${ordenId}`, propuestoPor: 'sistema' });

const registroProduccionOrdenCreada: Consumidor = {
  nombre: 'registro_produccion_orden_creada',
  modulo: 'registro',
  evento: 'produccion.orden_creada',
  async manejar(e, ctx, tx) {
    const carga = EVENTOS['produccion.orden_creada'].parse(e.carga);
    if (carga.totalCentimos <= 0) return;
    if (await deudaVivaPorOrigen(tx, ctx, ORIGEN, carga.id)) return;
    const concepto = `Orden ${carga.codigo}: ${carga.descripcion}`.slice(0, 200);
    await proponerCuenta(tx, carga.id, propuestaDeCuenta({ ...carga, concepto }));
  },
};

/** Los borradores pendientes de una orden, con sus argumentos. */
const pendientesDe = (tx: Transaccion, ctx: Contexto, herramientas: readonly NombreDeHerramienta[], origenRef: string) =>
  tx
    .select({ herramienta: borradores.herramienta, args: borradores.args, origenRef: borradores.origenRef })
    .from(borradores)
    .where(and(eq(borradores.tenantId, ctx.empresaId), inArray(borradores.herramienta, [...herramientas]), like(borradores.origenRef, origenRef), eq(borradores.estado, 'pendiente')));

async function retirar(tx: Transaccion, previos: Awaited<ReturnType<typeof pendientesDe>>, codigo: string): Promise<void> {
  for (const p of previos) {
    await retirarBorradores(tx, { herramienta: p.herramienta as NombreDeHerramienta, origenRef: p.origenRef!, motivo: `La orden ${codigo} se volvió a corregir`, resueltoPor: 'sistema' });
  }
}

/** Propone cobrar el saldo de la deuda viva de una orden. Sin deuda viva, sin saldo o con un cobro ya propuesto no hace nada. */
async function proponerCobroDeOrden(tx: Transaccion, ctx: Contexto, orden: { id: string; codigo: string }): Promise<void> {
  const viva = await deudaVivaPorOrigen(tx, ctx, ORIGEN, orden.id);
  if (!viva) return;
  const saldo = viva.totalCentimos - viva.abonadoCentimos;
  if (saldo <= 0) return;
  // Solo lectura: un cobro del saldo aún pendiente en la bandeja no se vuelve a proponer.
  if ((await pendientesDe(tx, ctx, ['deuda_abonar'], `${ORIGEN}:${orden.id}`)).length > 0) return;
  await proponerBorrador(tx, {
    herramienta: 'deuda_abonar',
    args: { id: viva.id, montoCentimos: saldo },
    resumen: `Cobrar lo que falta, ${formatearSoles(saldo)}, de la orden ${orden.codigo}`,
    origen: 'modulo',
    origenRef: `${ORIGEN}:${orden.id}`,
    propuestoPor: 'sistema',
  });
}

/** Una orden entregada propone cobrar lo que falta. */
const registroProduccionOrdenEntregada: Consumidor = {
  nombre: 'registro_produccion_orden_entregada',
  modulo: 'registro',
  evento: 'produccion.orden_entregada',
  async manejar(e, ctx, tx) {
    await proponerCobroDeOrden(tx, ctx, EVENTOS['produccion.orden_entregada'].parse(e.carga));
  },
};

/** «Anotar que ya me pagó»: la orden pide cobrar lo que falta. */
const registroProduccionCobroPedido: Consumidor = {
  nombre: 'registro_produccion_cobro_pedido',
  modulo: 'registro',
  evento: 'produccion.orden_cobro_pedido',
  async manejar(e, ctx, tx) {
    await proponerCobroDeOrden(tx, ctx, EVENTOS['produccion.orden_cobro_pedido'].parse(e.carga));
  },
};

/**
 * Una orden anulada propone anular su deuda viva, con prioridad alta. Si el cliente había dejado un adelanto, el resumen dice
 * qué se hizo con él: si se devolvió, hay que anular antes ese cobro; si se retuvo, la deuda queda por revisar a mano.
 */
const registroProduccionOrdenAnulada: Consumidor = {
  nombre: 'registro_produccion_orden_anulada',
  modulo: 'registro',
  evento: 'produccion.orden_anulada',
  async manejar(e, ctx, tx) {
    const carga = EVENTOS['produccion.orden_anulada'].parse(e.carga);
    const viva = await deudaVivaPorOrigen(tx, ctx, ORIGEN, carga.id);
    if (!viva) return;
    const nota =
      carga.destinoAdelanto === 'devuelto' ? ` (el adelanto de ${formatearSoles(carga.adelantoCentimos)} se devolvió: anula antes ese cobro)`
      : carga.destinoAdelanto === 'retenido' ? ` (se retuvo el adelanto de ${formatearSoles(carga.adelantoCentimos)}: revisa a mano el saldo)`
      : '';
    await proponerBorrador(tx, {
      herramienta: 'deuda_anular',
      args: { id: viva.id, motivo: `Orden ${carga.codigo} anulada` },
      resumen: `Anular la deuda de la orden ${carga.codigo}, que fue anulada${nota}`,
      origen: 'modulo',
      origenRef: `${ORIGEN}:${carga.id}`,
      prioridad: 'alta',
      propuestoPor: 'sistema',
    });
  },
};

/**
 * La orden se corrigió antes de que su cuenta existiera: la propuesta que sigue pendiente se pone al día, para que al aprobarla
 * la deuda nazca con lo vigente. Si pasa a tener (o a no tener) adelanto cambia de herramienta, así que se retira y se propone
 * otra. Sin propuesta pendiente (la descartó una persona) no hace nada.
 */
async function ponerAlDiaLaCuentaPropuesta(tx: Transaccion, ctx: Contexto, carga: Corregida): Promise<void> {
  const ref = `${ORIGEN}:${carga.id}`;
  const [previa] = await pendientesDe(tx, ctx, ['deuda_crear', 'deuda_crear_con_adelanto'], ref);
  if (!previa) return;
  const antes = previa.args as Record<string, unknown>;
  const nueva = propuestaDeCuenta({
    id: carga.id, codigo: carga.codigo, clienteId: carga.clienteId, concepto: typeof antes.concepto === 'string' ? antes.concepto : `Orden ${carga.codigo}`,
    totalCentimos: carga.totalNuevoCentimos, adelantoCentimos: carga.adelantoNuevoCentimos, entregaEl: carga.entregaNueva,
  });
  if (previa.herramienta === nueva.herramienta) {
    // Lo que la persona ya hubiera completado en la propuesta (cuenta, medio de pago) se conserva.
    await reproponerBorradores(tx, { herramienta: nueva.herramienta, origenRefEmpiezaCon: ref, aplica: (r) => r === ref, cambiar: (a) => ({ ...a, ...nueva.args }), resumen: nueva.resumen });
    return;
  }
  await retirar(tx, [previa], carga.codigo);
  await proponerCuenta(tx, carga.id, nueva);
}

/** La frase sobre el cliente cuando la orden cambió de dueño: con pagos anotados la cuenta no se puede pasar. */
const sobreElCliente = (viva: Deuda, carga: Corregida): string =>
  carga.clienteId !== viva.contactoId && viva.abonadoCentimos > 0 ? ' La cuenta sigue a nombre del cliente anterior porque ya tiene pagos.' : '';

/**
 * Propone que la cuenta vuelva a decir lo mismo que la orden: su total (`deuda_ajustar`, que no toca lo abonado), su cliente
 * si aún no hay pagos, y el vencimiento si vencía justo en la entrega anterior. Queda una sola propuesta pendiente: la de una
 * corrección anterior se retira.
 */
async function proponerAjusteDeOrden(tx: Transaccion, ctx: Contexto, evento: string, carga: Corregida, viva: Deuda): Promise<void> {
  const prefijo = `${ORIGEN}:${carga.id}:ajuste:`;
  const previos = await pendientesDe(tx, ctx, ['deuda_ajustar', 'deuda_editar'], `${prefijo}%`);
  await retirar(tx, previos, carga.codigo);
  const cuenta = (await cuentasDeTrabajos(tx, ctx, ORIGEN, [carga.id])).get(carga.id);
  const totalPorAjustar = (carga.totalNuevoCentimos !== carga.totalAnteriorCentimos || previos.length > 0) && !!cuenta && !cuadraConElTrabajo(cuenta, carga.totalNuevoCentimos);
  const cambiaCliente = carga.clienteId !== viva.contactoId && viva.abonadoCentimos === 0;
  const venciaConLaEntrega = viva.venceEn === carga.entregaAnterior || previos.some((p) => 'venceEn' in (p.args as object));
  const mueveVencimiento = viva.venceEn !== null && carga.entregaNueva !== viva.venceEn && venciaConLaEntrega;
  const vence = mueveVencimiento ? { venceEn: carga.entregaNueva } : {};
  const comun = { origen: 'modulo' as const, origenRef: `${prefijo}${evento}`, propuestoPor: 'sistema' };
  if (totalPorAjustar || cambiaCliente) {
    const total = formatearSoles(carga.totalNuevoCentimos);
    await proponerBorrador(tx, {
      ...comun,
      herramienta: 'deuda_ajustar',
      args: { id: viva.id, nuevoTotalCentimos: carga.totalNuevoCentimos, motivoCodigo: 'otro', motivoTexto: `Corrección de la orden ${carga.codigo}`, origenRef: comun.origenRef, ...(cambiaCliente && { contactoId: carga.clienteId }), ...vence },
      resumen: `Ajustar la cuenta de la orden ${carga.codigo}: ahora vale ${total} y la cuenta sigue en ${formatearSoles(viva.totalCentimos)}.${sobreElCliente(viva, carga)}`,
      prioridad: 'alta',
    });
  } else if (mueveVencimiento) {
    await proponerBorrador(tx, { ...comun, herramienta: 'deuda_editar', args: { id: viva.id, ...vence }, resumen: `La entrega de la orden ${carga.codigo} pasó a ${carga.entregaNueva ?? 'sin fecha'}: mover el vencimiento de su cuenta` });
  }
}

/**
 * El adelanto anotado en la orden cambió. Si subió, se propone cobrar lo que Finanzas todavía no tiene; si bajó por debajo de
 * lo ya cobrado, solo se avisa en la cuenta: anular un cobro lo decide una persona.
 */
async function proponerAdelantoDeOrden(tx: Transaccion, ctx: Contexto, carga: Corregida, viva: Deuda): Promise<void> {
  const origenRef = `${ORIGEN}:${carga.id}:adelanto`;
  const previos = await pendientesDe(tx, ctx, ['deuda_abonar', 'deuda_editar'], origenRef);
  const subio = carga.adelantoNuevoCentimos > carga.adelantoAnteriorCentimos;
  const bajo = carga.adelantoNuevoCentimos < carga.adelantoAnteriorCentimos;
  if (!subio && !bajo) return;
  await retirar(tx, previos, carga.codigo);
  const comun = { origen: 'modulo' as const, origenRef, propuestoPor: 'sistema' };
  const falta = Math.min(carga.adelantoNuevoCentimos, carga.totalNuevoCentimos) - viva.abonadoCentimos;
  if (falta > 0 && (subio || previos.length > 0)) {
    const resumen = `Cobrar ${formatearSoles(falta)}: el adelanto de la orden ${carga.codigo} ahora es ${formatearSoles(carga.adelantoNuevoCentimos)}`;
    await proponerBorrador(tx, { ...comun, herramienta: 'deuda_abonar', args: { id: viva.id, montoCentimos: falta }, resumen });
  } else if (bajo && viva.abonadoCentimos > carga.adelantoNuevoCentimos) {
    const aviso = `El adelanto de la orden ${carga.codigo} bajó de ${formatearSoles(carga.adelantoAnteriorCentimos)} a ${formatearSoles(carga.adelantoNuevoCentimos)} y aquí hay ${formatearSoles(viva.abonadoCentimos)} cobrados: si ese dinero no entró, anula el cobro.`;
    await proponerBorrador(tx, { ...comun, herramienta: 'deuda_editar', args: { id: viva.id, notas: notasConAviso(viva.notas, aviso) }, resumen: aviso.slice(0, 500), prioridad: 'alta' });
  }
}

/** Una orden corregida pone al día su cuenta, o la propuesta de crearla si todavía no se aprobó. */
const registroProduccionOrdenCorregida: Consumidor = {
  nombre: 'registro_produccion_orden_corregida',
  modulo: 'registro',
  evento: 'produccion.orden_corregida',
  async manejar(e, ctx, tx) {
    const carga = EVENTOS['produccion.orden_corregida'].parse(e.carga);
    const viva = await deudaVivaPorOrigen(tx, ctx, ORIGEN, carga.id);
    if (!viva) return ponerAlDiaLaCuentaPropuesta(tx, ctx, carga);
    await proponerAjusteDeOrden(tx, ctx, e.id, carga, viva);
    await proponerAdelantoDeOrden(tx, ctx, carga, viva);
  },
};

export const CONSUMIDORES_DE_PRODUCCION: readonly Consumidor[] = [
  registroProduccionOrdenCreada,
  registroProduccionOrdenEntregada,
  registroProduccionCobroPedido,
  registroProduccionOrdenAnulada,
  registroProduccionOrdenCorregida,
];
