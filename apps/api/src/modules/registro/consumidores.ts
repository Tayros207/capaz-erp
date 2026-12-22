import { EVENTOS, formatearSoles, type CargaDe } from '@capaz/shared';
import { and, eq, like } from 'drizzle-orm';
import { proponerBorrador, reproponerBorradores, retirarBorradores } from '../../core/borradores/proponer.js';
import { borradores } from '../../db/esquema/core-automatizaciones.js';
import type { Consumidor } from '../../core/eventos/tipos.js';
import type { Transaccion } from '../../infra/database/con-empresa.js';
import { hoyDeLaEmpresa } from '../../core/empresas/hoy.js';
import { propuestasAlCancelar } from './domain/cancelacion-de-pedido.js';
import { CONSUMIDORES_DE_PERSONAL } from './consumidores-de-personal.js';
import { CONSUMIDORES_DE_PRODUCCION } from './consumidores-de-produccion.js';
import { diaParaResumen, vencimientoDeCompra } from './domain/compra-a-credito.js';
import { normalizarNombre } from './domain/catalogos.js';
import { versionDePedidoEnReferencia } from './domain/ajuste.js';
import { categoriaConNombre } from './repositories/categorias.repository.js';
import { aFavorActual, ajustePorOrigen, ultimaVersionAjustada } from './repositories/ajustes.repository.js';
import { deudaVivaPorOrigen } from './repositories/deudas.repository.js';
import { plazoDePagoDeProveedor } from './repositories/proveedores.repository.js';

// Consumidores de eventos de otros módulos (ficha §4.5). Regla R5: un consumidor NUNCA ejecuta herramientas ni
// escribe en las tablas del módulo; solo lee sus propias tablas y PROPONE un borrador. El dinero lo confirma una
// persona en la bandeja. Aquí no se importa el ejecutor.

/** El tipo de origen con el que una deuda recuerda el pedido del que nació (par blando, sin llave foránea: R6). */
const ORIGEN_PEDIDO = 'pedido';
/** Ídem para la recepción de una compra (la deuda por pagar nace al recibir, por lo recibido: P3-4). */
const ORIGEN_COMPRA = 'compra';

/** Un pedido confirmado con importe propone su cuenta por cobrar, salvo que ya exista una deuda viva de ese pedido. */
export const registroPedidoConfirmado: Consumidor = {
  nombre: 'registro_pedido_confirmado',
  modulo: 'registro',
  evento: 'pedido.confirmado',
  async manejar(e, ctx, tx) {
    const carga = EVENTOS['pedido.confirmado'].parse(e.carga);
    if (carga.totalCentimos <= 0) return;
    if (await deudaVivaPorOrigen(tx, ctx, ORIGEN_PEDIDO, carga.id)) return;
    await proponerBorrador(tx, {
      herramienta: 'deuda_crear',
      args: {
        tipo: 'por_cobrar',
        contactoId: carga.clienteId,
        concepto: `Pedido ${carga.codigo}`,
        totalCentimos: carga.totalCentimos,
        venceEn: carga.entregaEl ?? undefined,
        origenTipo: ORIGEN_PEDIDO,
        origenId: carga.id,
      },
      resumen: `Cobrar ${formatearSoles(carga.totalCentimos)} por el pedido ${carga.codigo}`,
      origen: 'modulo',
      origenRef: `pedido:${carga.id}`,
      propuestoPor: 'sistema',
    });
  },
};

/** Lo que seguía propuesto y ya no corresponde: crear la deuda del pedido o ajustarla por una corrección anterior. */
async function retirarPropuestasDelPedido(tx: Transaccion, ctx: Parameters<Consumidor['manejar']>[1], carga: CargaDe<'pedido.cancelado'>): Promise<void> {
  const ref = `pedido:${carga.id}`;
  const retiro = { motivo: `El pedido ${carga.codigo} se canceló`, resueltoPor: 'sistema' };
  await retirarBorradores(tx, { herramienta: 'deuda_crear', origenRef: ref, ...retiro });
  const ajustes = await tx
    .select({ origenRef: borradores.origenRef })
    .from(borradores)
    .where(and(eq(borradores.tenantId, ctx.empresaId), eq(borradores.herramienta, 'deuda_ajustar'), like(borradores.origenRef, `${ref}:v%`), eq(borradores.estado, 'pendiente')));
  for (const a of ajustes) await retirarBorradores(tx, { herramienta: 'deuda_ajustar', origenRef: a.origenRef!, ...retiro });
}

/**
 * Un pedido cancelado retira lo que seguía propuesto para él y, si tiene deuda viva, propone qué hacer según lo ya pagado
 * (`domain/cancelacion-de-pedido.ts`), con prioridad alta. Sin deuda viva no propone nada.
 */
export const registroPedidoCancelado: Consumidor = {
  nombre: 'registro_pedido_cancelado',
  modulo: 'registro',
  evento: 'pedido.cancelado',
  async manejar(e, ctx, tx) {
    const carga = EVENTOS['pedido.cancelado'].parse(e.carga);
    await retirarPropuestasDelPedido(tx, ctx, carga);
    const viva = await deudaVivaPorOrigen(tx, ctx, ORIGEN_PEDIDO, carga.id);
    if (!viva) return;
    for (const propuesta of propuestasAlCancelar(carga, viva)) {
      await proponerBorrador(tx, { ...propuesta, origen: 'modulo', origenRef: `pedido:${carga.id}`, prioridad: 'alta', propuestoPor: 'sistema' });
    }
  },
};

/** Un pedido entregado con saldo pendiente propone cobrarlo. Sin deuda viva, sin saldo o con un cobro ya propuesto no hace nada. */
export const registroPedidoEntregado: Consumidor = {
  nombre: 'registro_pedido_entregado',
  modulo: 'registro',
  evento: 'pedido.entregado',
  async manejar(e, ctx, tx) {
    const carga = EVENTOS['pedido.entregado'].parse(e.carga);
    const viva = await deudaVivaPorOrigen(tx, ctx, ORIGEN_PEDIDO, carga.id);
    if (!viva) return;
    const saldo = viva.totalCentimos - viva.abonadoCentimos;
    if (saldo <= 0) return;
    // Solo lectura: un cobro del saldo aún pendiente en la bandeja no se vuelve a proponer.
    const [pendiente] = await tx
      .select({ id: borradores.id })
      .from(borradores)
      .where(and(eq(borradores.tenantId, ctx.empresaId), eq(borradores.herramienta, 'deuda_abonar'), eq(borradores.origenRef, `pedido:${carga.id}`), eq(borradores.estado, 'pendiente')))
      .limit(1);
    if (pendiente) return;
    await proponerBorrador(tx, {
      herramienta: 'deuda_abonar',
      args: { id: viva.id, montoCentimos: saldo },
      resumen: `Cobrar el saldo de ${formatearSoles(saldo)} del pedido ${carga.codigo}`,
      origen: 'modulo',
      origenRef: `pedido:${carga.id}`,
      propuestoPor: 'sistema',
    });
  },
};

/** Una compra recibida con importe propone su cuenta por pagar por lo recibido; el origen es la recepción, así no se duplica. */
export const registroCompraRecibida: Consumidor = {
  nombre: 'registro_compra_recibida',
  modulo: 'registro',
  evento: 'compra.recibida',
  async manejar(e, ctx, tx) {
    const carga = EVENTOS['compra.recibida'].parse(e.carga);
    if (carga.totalRecibidoCentimos <= 0) return;
    if (await deudaVivaPorOrigen(tx, ctx, ORIGEN_COMPRA, carga.recepcionId)) return;
    // Un proveedor con plazo (ficha comercial del núcleo) vence a ese plazo contado desde el día de la recepción.
    const hoy = await hoyDeLaEmpresa(tx, new Date(e.creadoEn));
    const venceEn = vencimientoDeCompra(hoy.dia, await plazoDePagoDeProveedor(tx, ctx, carga.proveedorId));
    await proponerBorrador(tx, {
      herramienta: 'deuda_crear',
      args: {
        tipo: 'por_pagar',
        contactoId: carga.proveedorId,
        concepto: `Compra ${carga.numero}`,
        totalCentimos: carga.totalRecibidoCentimos,
        origenTipo: ORIGEN_COMPRA,
        origenId: carga.recepcionId,
        ...(venceEn && { fecha: hoy.dia, venceEn }),
      },
      resumen: `Pagar ${formatearSoles(carga.totalRecibidoCentimos)} por la compra ${carga.numero}${venceEn ? ` (vence el ${diaParaResumen(venceEn)})` : ''}`,
      origen: 'modulo',
      origenRef: `compra:${carga.recepcionId}`,
      propuestoPor: 'sistema',
    });
  },
};

/** Un adelanto de sueldo propone un egreso en «Sueldos». El colaborador no viaja: solo el id del adelanto en `origenRef`. */
export const registroAdelantoRegistrado: Consumidor = {
  nombre: 'registro_adelanto_registrado',
  modulo: 'registro',
  evento: 'adelanto.registrado',
  async manejar(e, ctx, tx) {
    const carga = EVENTOS['adelanto.registrado'].parse(e.carga);
    if (carga.montoCentimos <= 0) return;
    // Lee su propia tabla; si la empresa borró o archivó «Sueldos», el borrador va sin categoría y la persona la elige.
    const sueldos = await categoriaConNombre(tx, ctx, 'egreso', normalizarNombre('Sueldos'));
    await proponerBorrador(tx, {
      herramienta: 'movimiento_registrar',
      args: {
        tipo: 'egreso',
        montoCentimos: carga.montoCentimos,
        fecha: carga.fecha,
        categoriaId: sueldos?.id,
        // El medio con que se entregó (0055). Los eventos anteriores no lo traen: la herramienta pone efectivo.
        ...(carga.medioDePago && { medioDePago: carga.medioDePago }),
        descripcion: 'Adelanto de sueldo',
        origen: 'modulo',
        origenRef: `adelanto:${carga.adelantoId}`,
      },
      resumen: `Registrar el egreso de ${formatearSoles(carga.montoCentimos)} por un adelanto de sueldo`,
      origen: 'modulo',
      origenRef: `adelanto:${carga.adelantoId}`,
      propuestoPor: 'sistema',
    });
  },
};

/** Un pedido con la entrega corregida propone mover el vencimiento de su deuda viva, solo si vencía justo en la entrega anterior. */
export const registroPedidoDatosEditados: Consumidor = {
  nombre: 'registro_pedido_datos_editados',
  modulo: 'registro',
  evento: 'pedido.datos_editados',
  async manejar(e, ctx, tx) {
    const carga = EVENTOS['pedido.datos_editados'].parse(e.carga);
    if (carga.entregaNueva === carga.entregaAnterior) return;
    const viva = await deudaVivaPorOrigen(tx, ctx, ORIGEN_PEDIDO, carga.id);
    if (viva?.venceEn == null || viva.venceEn !== carga.entregaAnterior) return;
    await proponerBorrador(tx, {
      herramienta: 'deuda_editar',
      args: { id: viva.id, venceEn: carga.entregaNueva },
      resumen: `Mover el vencimiento de la deuda del pedido ${carga.codigo} al ${carga.entregaNueva ?? 'sin fecha'}, porque cambió la entrega`,
      origen: 'modulo',
      origenRef: `pedido:${carga.id}`,
      propuestoPor: 'sistema',
    });
  },
};

/**
 * Respaldo de «Corregir venta»: un pedido corregido cuya deuda viva no cuadra con el total nuevo (porque quien corrigió no
 * lleva Finanzas, o corrigió solo el pedido) propone `deuda_ajustar` como borrador (R5: no ajusta por su cuenta). Si la deuda ya
 * cuadra, o ya hay un ajuste o un borrador con esa referencia (`pedido:<id>:v<n>`), no hace nada: dos entregas no duplican.
 * «Cuadra»: la deuda vale el total nuevo, o lo abonado si el cliente ya pagó más, y el excedente a su favor registrado es el que corresponde.
 */
export const registroPedidoCorregido: Consumidor = {
  nombre: 'registro_pedido_corregido',
  modulo: 'registro',
  evento: 'pedido.corregido',
  async manejar(e, ctx, tx) {
    const carga = EVENTOS['pedido.corregido'].parse(e.carga);
    const viva = await deudaVivaPorOrigen(tx, ctx, ORIGEN_PEDIDO, carga.id);
    if (!viva) {
      await ponerAlDiaLaPropuestaDeCobro(tx, carga);
      return;
    }
    // Llegó tarde: la deuda ya se ajustó con una versión más nueva del pedido. Proponer esta la haría retroceder.
    const ultima = await ultimaVersionAjustada(tx, ctx, viva.id, carga.id);
    if (ultima !== null && ultima > carga.versionNueva) return;
    await ponerAlDiaLosAjustesViejos(tx, carga);
    const origenRef = `pedido:${carga.id}:v${carga.versionNueva}`;
    if (await ajustePorOrigen(tx, ctx, origenRef)) return;
    const aFavorEsperado = Math.max(0, viva.abonadoCentimos - carga.totalNuevoCentimos);
    if (viva.totalCentimos === Math.max(carga.totalNuevoCentimos, viva.abonadoCentimos) && (await aFavorActual(tx, ctx, viva.id)) === aFavorEsperado) return;
    const [pendiente] = await tx
      .select({ id: borradores.id })
      .from(borradores)
      .where(and(eq(borradores.tenantId, ctx.empresaId), eq(borradores.herramienta, 'deuda_ajustar'), eq(borradores.origenRef, origenRef), eq(borradores.estado, 'pendiente')))
      .limit(1);
    if (pendiente) return;
    await proponerBorrador(tx, {
      herramienta: 'deuda_ajustar',
      args: { id: viva.id, nuevoTotalCentimos: carga.totalNuevoCentimos, motivoCodigo: 'otro', motivoTexto: `Corrección del pedido ${carga.codigo} (versión ${carga.versionAnterior} a ${carga.versionNueva})`, origenRef },
      resumen: `Ajustar la deuda del pedido ${carga.codigo}: el total pasó de ${formatearSoles(carga.totalAnteriorCentimos)} a ${formatearSoles(carga.totalNuevoCentimos)} (la deuda sigue en ${formatearSoles(viva.totalCentimos)})`,
      origen: 'modulo',
      origenRef,
      prioridad: 'alta',
      propuestoPor: 'sistema',
    });
  },
};

/**
 * El pedido se corrigió antes de que su deuda existiera: la propuesta `deuda_crear` que sigue pendiente en la bandeja se pone al
 * día (total, cliente y vencimiento) para que, al aprobarla, la deuda nazca con lo vigente y no con el total viejo. Sigue siendo
 * una propuesta (R5: aquí no se ejecuta ni se escribe nada del módulo; lo hace el núcleo de borradores). Si ya estaba al día, nada.
 */
async function ponerAlDiaLaPropuestaDeCobro(tx: Transaccion, carga: CargaDe<'pedido.corregido'>): Promise<void> {
  const ref = `pedido:${carga.id}`;
  await reproponerBorradores(tx, {
    herramienta: 'deuda_crear',
    origenRefEmpiezaCon: ref,
    aplica: (r) => r === ref,
    cambiar: (previos) => ({
      ...previos,
      totalCentimos: carga.totalNuevoCentimos,
      contactoId: carga.clienteId,
      ...(carga.entregaNueva !== carga.entregaAnterior && carga.entregaNueva !== null && { venceEn: carga.entregaNueva }),
    }),
    resumen: `Cobrar ${formatearSoles(carga.totalNuevoCentimos)} por el pedido ${carga.codigo} (versión ${carga.versionNueva})`,
  });
}

/**
 * Propuestas de ajuste de versiones anteriores del pedido que siguen pendientes: se ponen al día con el total vigente. Así,
 * aprobarlas tarde nunca hace retroceder la deuda (p. ej., alguien bajó el precio, el dueño lo devolvió y Finanzas aprueba después
 * la propuesta vieja); si la deuda ya cuadra, al aprobarlas no habrá nada que ajustar.
 */
async function ponerAlDiaLosAjustesViejos(tx: Transaccion, carga: CargaDe<'pedido.corregido'>): Promise<void> {
  await reproponerBorradores(tx, {
    herramienta: 'deuda_ajustar',
    origenRefEmpiezaCon: `pedido:${carga.id}:v`,
    aplica: (r) => (versionDePedidoEnReferencia(r)?.version ?? Number.POSITIVE_INFINITY) < carga.versionNueva,
    cambiar: (previos) => ({ ...previos, nuevoTotalCentimos: carga.totalNuevoCentimos }),
    resumen: `Ajustar la deuda del pedido ${carga.codigo} a ${formatearSoles(carga.totalNuevoCentimos)}: el total vigente (versión ${carga.versionNueva})`,
  });
}

export const CONSUMIDORES_DE_REGISTRO: readonly Consumidor[] = [registroPedidoCorregido, registroPedidoConfirmado, registroPedidoCancelado, registroPedidoEntregado, registroCompraRecibida, registroAdelantoRegistrado, ...CONSUMIDORES_DE_PERSONAL, ...CONSUMIDORES_DE_PRODUCCION, registroPedidoDatosEditados];
