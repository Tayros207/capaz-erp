import { exito, rechazo, type PagoDto, type PagoOmitidoDto } from '@capaz/shared';
import { hoyDeLaEmpresa, type HoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { hashCanonico } from '../../../core/herramientas/confirmacion.js';
import { definirHerramienta, type ContextoDeHerramienta } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import type { EstadoDeDeuda } from '../domain/deuda.js';
import { codigoDePago } from '../domain/codigos.js';
import { aprobacionesNecesarias, evaluarAprobacion, soloSeApruebaPendiente } from '../domain/pagos-aprobacion.js';
import { puedeRechazarse, type EstadoDePago } from '../domain/pagos-estados.js';
import { formatearMonto } from '../domain/pagos-limites.js';
import { cabeEnElSaldo, deudaSePuedePagar } from '../domain/pagos-saldo.js';
import { verCuenta } from '../repositories/cuentas-de-proveedor.repository.js';
import { bloquearDeuda } from '../repositories/deudas.repository.js';
import { bloquearConfig, leerConfig, type ConfigDePagos } from '../repositories/pagos-config.repository.js';
import { anotarEvento } from '../repositories/pagos-eventos.repository.js';
import { bloquearPagos, cambiarPago, comprometidoDelDia, comprometidoEnLaDeuda, verPagos, type PagoCompleto } from '../repositories/pagos.repository.js';
import { MODULO, propietarioDe } from './comun.js';
import { comoCuentaParaPagar, ID_DE_PAGO_DE_EJEMPLO, pagoComoDto, sqlAhora } from './pagos-comun.js';

// Aprobar y rechazar pagos, varios a la vez (§5.2). Cada pago se evalúa por separado con las mismas reglas: los que pasan
// cambian y dejan su evento; los que no, se informan con la razón y no cambian nada. Quien programó un pago no lo aprueba
// (salvo el modo de un solo usuario) y el tope por pago y por día se cumple siempre.

type Omitido = { ok: false; mensaje: string };
const IDS = { nombre: 'ids', queSeAnota: 'Los pagos, hasta 50 a la vez.', ejemplo: `["${ID_DE_PAGO_DE_EJEMPLO}"]` };
const codigoDe = (p: PagoCompleto) => codigoDePago(p.anio, p.numero);
const auditarLote = (a: { ids: string[] }, d: { pagos: PagoDto[]; omitidos: PagoOmitidoDto[] } | null) => ({
  entidadTipo: 'pago',
  entidadId: a.ids[0],
  resumen: { pedidos: a.ids.length, cambiados: d?.pagos.length ?? 0, omitidos: d?.omitidos.length ?? 0 },
});

/** Los pagos que cambiaron, ya guardados, uno tras otro (una transacción atiende una consulta a la vez). */
async function dtosDe(tx: Transaccion, ctx: ContextoDeHerramienta, ids: readonly string[], config: ConfigDePagos): Promise<PagoDto[]> {
  const salida: PagoDto[] = [];
  for (const id of ids) salida.push(await pagoComoDto(tx, ctx, id, config));
  return salida;
}

/** La deuda y la cuenta del pago, comprobadas, más lo que ya se aprobó hoy. Devuelve el motivo si el pago no puede aprobarse. */
async function aprobarUno(tx: Transaccion, ctx: ContextoDeHerramienta, pago: PagoCompleto, config: ConfigDePagos, hoy: HoyDeLaEmpresa): Promise<{ ok: true; evento: 'aprobado' | 'primera_aprobacion' } | Omitido> {
  const pendiente = soloSeApruebaPendiente(pago.estado as EstadoDePago);
  if (!pendiente.ok) return { ok: false, mensaje: pendiente.mensaje };
  const deuda = await bloquearDeuda(tx, ctx, pago.deudaId, null);
  if (!deuda) return { ok: false, mensaje: 'No existe la deuda de este pago.' };
  const saldoDeuda = { estado: deuda.estado as EstadoDeDeuda, tipo: deuda.tipo, totalCentimos: deuda.totalCentimos, abonadoCentimos: deuda.abonadoCentimos };
  const pagable = deudaSePuedePagar(saldoDeuda);
  if (!pagable.ok) return { ok: false, mensaje: pagable.mensaje };
  const cabe = cabeEnElSaldo(pago.montoCentimos, saldoDeuda, await comprometidoEnLaDeuda(tx, ctx, deuda.id, pago.id));
  if (!cabe.ok) return { ok: false, mensaje: cabe.mensaje };
  const moneda = pago.moneda as 'PEN';
  const cuenta = pago.cuentaDestinoId ? await verCuenta(tx, ctx, pago.cuentaDestinoId) : null;
  const r = evaluarAprobacion({
    pago: { estado: pago.estado as EstadoDePago, montoCentimos: pago.montoCentimos, moneda, creadoPor: pago.creadoPor, aprobadores: pago.aprobadores, proveedorId: pago.proveedorId },
    aprobador: ctx.usuarioId,
    limites: config.limites[moneda],
    unSoloUsuario: config.unSoloUsuario,
    comprometidoDelDiaCentimos: await comprometidoDelDia(tx, ctx, moneda, hoy.dia, hoy.zona, pago.id),
    cuenta: comoCuentaParaPagar(cuenta),
  });
  if (!r.ok) return { ok: false, mensaje: r.mensaje };
  const hecho = await cambiarPago(tx, ctx, pago.id, 'pendiente', { aprobadores: r.aprobadores, estado: r.estado, aprobadoEn: r.estado === 'aprobado' ? sqlAhora() : null });
  if (!hecho) return { ok: false, mensaje: 'El pago cambió mientras se aprobaba: vuelve a intentarlo.' };
  const evento = r.estado === 'aprobado' ? 'aprobado' : 'primera_aprobacion';
  await anotarEvento(tx, ctx, { entidad: 'pago', pagoId: pago.id, accion: evento, estadoAnterior: 'pendiente', estadoNuevo: r.estado, datos: { aprobadores: r.aprobadores, necesarias: r.necesarias, faltan: r.faltan, unSoloUsuario: config.unSoloUsuario } });
  return { ok: true, evento };
}

export const pagosAprobar = definirHerramienta('pagos_aprobar', {
  modulo: MODULO,
  permiso: 'registro:pagos_aprobar',
  criticidad: 'critica',
  ayuda: {
    titulo: 'Aprobar pagos a proveedores',
    paraQueSirve: 'Aprueba uno o varios pagos pendientes. Quien programó un pago no lo aprueba (salvo el modo de un solo usuario). Los pagos desde el monto de segunda aprobación necesitan a dos personas distintas. El máximo por pago y por día se cumple siempre. La cuenta de destino debe estar verificada. Los pagos que no pasan se informan con su razón y no cambian.',
    cuandoUsarla: 'Al revisar la bandeja «Por aprobar», después de comprobar proveedor, monto, vencimiento y cuenta.',
    campos: [IDS],
    ejemploTecleado: 'aprobar los pagos PAG-2026-0007 y PAG-2026-0008',
    ejemploHablado: 'aprueba los pagos de hoy a Papelera Lima',
    erroresComunes: ['No puedes aprobar un pago que programaste tú.', 'El pago supera el máximo por pago o el día ya llegó a su máximo.', 'La cuenta de destino falta, no está verificada o es de otro proveedor.', 'Falta la segunda aprobación de otra persona.', 'La confirmación venció o los pagos cambiaron: vuelve a pedirla.'],
    relacionadas: ['pagos_listar', 'pagos_rechazar', 'pago_ver', 'pagos_config_ver'],
  },
  auditar: auditarLote,
  async resumir(a, ctx, tx) {
    const pagos = [...(await verPagos(tx, ctx, a.ids, propietarioDe(ctx))).values()];
    if (pagos.length === 0) return { ok: false, error: rechazo('no_encontrado', 'No existe ninguno de esos pagos.').error };
    const config = await leerConfig(tx, ctx);
    const total = pagos.reduce((t, p) => t + p.montoCentimos, 0);
    const lista = pagos.slice(0, 5).map((p) => `${codigoDe(p)} ${p.proveedorNombre} ${formatearMonto(p.moneda as 'PEN', p.montoCentimos)}`).join('; ');
    const resto = pagos.length > 5 ? ` y ${pagos.length - 5} más` : '';
    const dos = pagos.some((p) => aprobacionesNecesarias(p.montoCentimos, config.limites[p.moneda as 'PEN'], config.unSoloUsuario) === 2);
    const nota = dos ? ' Los pagos grandes necesitan la aprobación de dos personas distintas: la tuya cuenta como una.' : '';
    return {
      ok: true,
      resumen: {
        resumen: `Aprobarás ${pagos.length} ${pagos.length === 1 ? 'pago' : 'pagos'} por ${formatearMonto(pagos[0]!.moneda as 'PEN', total)}: ${lista}${resto}.${nota}`,
        huella: hashCanonico(pagos.map((p) => ({ id: p.id, estado: p.estado, monto: p.montoCentimos, cuenta: p.cuentaDestinoId, aprobadores: p.aprobadores, vence: p.venceEn })).sort((x, y) => x.id.localeCompare(y.id))),
      },
    };
  },
  async ejecutar(a, ctx, tx) {
    // Primero la configuración (bloqueada): las aprobaciones de la empresa se turnan y el tope del día no se pasa por una carrera.
    const config = await bloquearConfig(tx, ctx);
    const pagos = await bloquearPagos(tx, ctx, a.ids, propietarioDe(ctx));
    const hoy = await hoyDeLaEmpresa(tx);
    const cambiados: string[] = [];
    const omitidos: PagoOmitidoDto[] = [];
    for (const id of a.ids) {
      const pago = pagos.get(id);
      if (!pago) {
        omitidos.push({ id, codigo: null, mensaje: 'No existe ese pago.' });
        continue;
      }
      const r = await aprobarUno(tx, ctx, pago, config, hoy);
      if (r.ok) cambiados.push(id);
      else omitidos.push({ id, codigo: codigoDe(pago), mensaje: r.mensaje });
    }
    return exito({ pagos: await dtosDe(tx, ctx, cambiados, config), omitidos });
  },
});

export const pagosRechazar = definirHerramienta('pagos_rechazar', {
  modulo: MODULO,
  permiso: 'registro:pagos_aprobar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Rechazar pagos a proveedores',
    paraQueSirve: 'Rechaza uno o varios pagos pendientes o aprobados, con el motivo. El pago queda rechazado y se borran sus aprobaciones; quien lo programó puede corregirlo y entonces vuelve a pendiente.',
    cuandoUsarla: 'Cuando algo no cuadra (monto, proveedor, cuenta o vencimiento) y el pago no debe seguir como está.',
    campos: [IDS, { nombre: 'motivo', queSeAnota: 'Por qué se rechaza; lo verá quien lo programó.', ejemplo: 'El monto no coincide con la factura' }],
    ejemploTecleado: 'rechazar el pago PAG-2026-0008 porque el monto no coincide con la factura',
    ejemploHablado: 'rechaza el pago ocho, el monto no es el de la factura',
    erroresComunes: ['Un pago en lote, pagado, rechazado o anulado no se rechaza.', 'Falta el motivo.'],
    relacionadas: ['pagos_aprobar', 'pago_editar', 'pago_anular'],
  },
  auditar: auditarLote,
  async ejecutar(a, ctx, tx) {
    const pagos = await bloquearPagos(tx, ctx, a.ids, propietarioDe(ctx));
    const config = await leerConfig(tx, ctx);
    const cambiados: string[] = [];
    const omitidos: PagoOmitidoDto[] = [];
    for (const id of a.ids) {
      const pago = pagos.get(id);
      if (!pago) {
        omitidos.push({ id, codigo: null, mensaje: 'No existe ese pago.' });
        continue;
      }
      const estado = pago.estado as EstadoDePago;
      const regla = puedeRechazarse(estado);
      const hecho = regla.ok && (await cambiarPago(tx, ctx, id, estado, { estado: 'rechazado', aprobadores: [], aprobadoEn: null, rechazadoPor: ctx.usuarioId, rechazadoEn: sqlAhora(), motivoRechazo: a.motivo }));
      if (!hecho) {
        omitidos.push({ id, codigo: codigoDe(pago), mensaje: regla.ok ? 'El pago cambió mientras se rechazaba: vuelve a intentarlo.' : regla.mensaje });
        continue;
      }
      await anotarEvento(tx, ctx, { entidad: 'pago', pagoId: id, accion: 'rechazado', estadoAnterior: estado, estadoNuevo: 'rechazado', motivo: a.motivo, datos: { aprobacionesBorradas: pago.aprobadores.length } });
      cambiados.push(id);
    }
    return exito({ pagos: await dtosDe(tx, ctx, cambiados, config), omitidos });
  },
});
