import { exito, formatearSoles, rechazo, type ErrorDeRespuesta } from '@capaz/shared';
import { hashCanonico } from '../../../core/herramientas/confirmacion.js';
import { definirHerramienta, type ContextoDeHerramienta } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { saldoDeAdelanto } from '../domain/pago.js';
import { adelantosAnteriores, adelantosPorId, bloquearAdelantos, confirmarQueSeDeben, saldarAdelantos, type Adelanto } from '../repositories/adelantos.repository.js';
import { pendientesQueDescuentan } from '../repositories/pagos.repository.js';
import { ID_DE_EJEMPLO, MODULO } from './comunes.js';
import { aAdelantoDto, datosDeSaldo } from './mapeo.js';
import { sinAccesoAPagos } from './pagos-comunes.js';

// Cerrar adelantos a mano y el paso «Adelantos anteriores». Mientras un adelanto anterior no se confirme aquí, el
// servidor no lo descuenta de ningún pago (lo impiden `esDescontable` y `comprobarAdelantos`).

export const MOTIVO_DE_ANTERIORES = 'Descontado antes de usar Pagos';
const saldoDe = (a: Adelanto): number => saldoDeAdelanto(datosDeSaldo(a));
const suma = (filas: readonly Adelanto[]): number => filas.reduce((s, a) => s + saldoDe(a), 0);
const error = (codigo: ErrorDeRespuesta['codigo'], mensaje: string) => ({ ok: false as const, error: { codigo, mensaje } });

/** Los adelantos a saldar, ya comprobados: existen, siguen vivos y ningún pago por pagar los descuenta. */
async function porSaldar(tx: Transaccion, ctx: ContextoDeHerramienta, ids: readonly string[]): Promise<{ ok: true; filas: Adelanto[] } | ReturnType<typeof error>> {
  const unicos = [...new Set(ids)];
  const filas = await adelantosPorId(tx, ctx, unicos);
  if (filas.length !== unicos.length) return error('no_encontrado', 'Uno de los adelantos no existe.');
  if (filas.some((a) => a.estado === 'anulado' || a.saldadoEn)) return error('conflicto', 'Uno de los adelantos ya está anulado o cerrado.');
  if ((await pendientesQueDescuentan(tx, ctx, unicos)) > 0) return error('conflicto', 'Uno de los adelantos está en un pago por pagar: descarta ese pago primero.');
  return { ok: true, filas };
}

export const adelantosSaldar = definirHerramienta('adelantos_saldar', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:anular',
  criticidad: 'critica',
  ayuda: {
    titulo: 'Dar por cerrados unos adelantos',
    paraQueSirve: 'Cierra a mano lo que falta por descontar de uno o varios adelantos, sin descontarlo de ningún pago: porque ya se cobró por fuera, se perdona o la persona lo devolvió. No se borra nada: queda el motivo.',
    cuandoUsarla: 'Cuando un adelanto ya no se va a descontar del sueldo.',
    campos: [
      { nombre: 'ids', queSeAnota: 'Los adelantos a cerrar.', ejemplo: `["${ID_DE_EJEMPLO}"]` },
      { nombre: 'motivo', queSeAnota: 'Por qué se cierran.', ejemplo: 'Lo devolvió en efectivo' },
    ],
    ejemploTecleado: 'da por cerrado el adelanto ADE-2026-0004, lo devolvió en efectivo',
    ejemploHablado: 'cierra el adelanto de Rosa, ya me lo devolvió',
    erroresComunes: ['Uno de los adelantos ya está anulado o cerrado.', 'Uno de los adelantos está en un pago por pagar: descarta ese pago primero.'],
    relacionadas: ['adelantos_listar', 'adelanto_anular'],
  },
  auditar: (a, d) => ({ entidadTipo: 'adelanto', ...(d && { resumen: { saldados: d.saldados, pedidos: a.ids.length } }) }),
  async resumir(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return error('sin_permiso', sinAcceso);
    const r = await porSaldar(tx, ctx, args.ids);
    if (!r.ok) return r;
    return {
      ok: true,
      resumen: {
        resumen: `Darás por cerrados ${r.filas.length} adelanto(s): ${formatearSoles(suma(r.filas))} que ya no se descontarán de ningún pago. No se puede deshacer.`,
        huella: hashCanonico(r.filas.map((a) => `${a.id}:${saldoDe(a)}`).sort((x, y) => x.localeCompare(y))),
      },
    };
  },
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    await bloquearAdelantos(tx, ctx, args.ids);
    const r = await porSaldar(tx, ctx, args.ids);
    if (!r.ok) return r;
    const saldados = await saldarAdelantos(tx, ctx, r.filas.map((a) => a.id), args.motivo);
    return exito({ saldados, totalCentimos: suma(r.filas) });
  },
});

export const adelantosAnterioresVer = definirHerramienta('adelantos_anteriores_ver', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:pagos',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Ver los adelantos anteriores a Pagos',
    paraQueSirve: 'Lista los adelantos que ya estaban registrados antes de empezar a usar Pagos y de los que nadie ha dicho todavía si se deben. Mientras estén aquí, no se descuentan de ningún pago.',
    cuandoUsarla: 'La primera vez que se usa Pagos, antes de confirmar cuáles se deben todavía.',
    campos: [],
    ejemploTecleado: 'qué adelantos anteriores faltan confirmar',
    ejemploHablado: 'qué adelantos viejos tengo sin revisar',
    erroresComunes: ['Los pagos y lo que gana cada persona solo los ven el dueño y los administradores.'],
    relacionadas: ['adelantos_anteriores_confirmar'],
  },
  async ejecutar(_args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    const filas = await adelantosAnteriores(tx, ctx);
    return exito({ items: filas.map(aAdelantoDto), totalCentimos: suma(filas) });
  },
});

/** Reparte los anteriores entre los que se deben y los que se dan por descontados; rechaza un id que no sea anterior. */
function repartir(anteriores: readonly Adelanto[], seDeben: readonly string[]): { ok: true; deben: Adelanto[]; resto: Adelanto[] } | ReturnType<typeof error> {
  if (anteriores.length === 0) return error('conflicto', 'No hay adelantos anteriores por confirmar.');
  const pedidos = new Set(seDeben);
  const deben = anteriores.filter((a) => pedidos.has(a.id));
  if (deben.length !== pedidos.size) return error('argumentos_invalidos', 'Uno de los adelantos indicados no está entre los anteriores por confirmar.');
  return { ok: true, deben, resto: anteriores.filter((a) => !pedidos.has(a.id)) };
}

export const adelantosAnterioresConfirmar = definirHerramienta('adelantos_anteriores_confirmar', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:anular',
  criticidad: 'critica',
  ayuda: {
    titulo: 'Confirmar los adelantos anteriores a Pagos',
    paraQueSirve: 'Resuelve de una vez los adelantos que existían antes de usar Pagos: los que indiques como «se deben» quedan por descontar en los próximos pagos; todos los demás se dan por descontados. Hasta hacerlo, ninguno se descuenta.',
    cuandoUsarla: 'Una sola vez, al empezar a pagar desde el sistema. Si hay más de 500, se repite.',
    campos: [{ nombre: 'seDeben', queSeAnota: 'Los adelantos anteriores que todavía se deben (puede ir vacío).', ejemplo: `["${ID_DE_EJEMPLO}"]` }],
    ejemploTecleado: 'da por descontados todos los adelantos anteriores',
    ejemploHablado: 'los adelantos viejos ya están descontados, menos el de Rosa',
    erroresComunes: ['No hay adelantos anteriores por confirmar.', 'Uno de los adelantos indicados no está entre los anteriores por confirmar.', 'La confirmación venció o los adelantos cambiaron: vuelve a pedirla.'],
    relacionadas: ['adelantos_anteriores_ver', 'pagos_personal_periodo'],
  },
  auditar: (_a, d) => ({ entidadTipo: 'adelanto', ...(d && { resumen: { dadosPorDescontados: d.dadosPorDescontados, quedanPorDescontar: d.quedanPorDescontar } }) }),
  async resumir(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return error('sin_permiso', sinAcceso);
    const r = repartir(await adelantosAnteriores(tx, ctx), args.seDeben);
    if (!r.ok) return r;
    return {
      ok: true,
      resumen: {
        resumen: `Darás por descontados ${r.resto.length} adelanto(s) anteriores (${formatearSoles(suma(r.resto))}) y quedarán por descontar ${r.deben.length} (${formatearSoles(suma(r.deben))}). No se puede deshacer.`,
        huella: hashCanonico({ deben: r.deben.map((a) => a.id).sort((x, y) => x.localeCompare(y)), resto: r.resto.map((a) => a.id).sort((x, y) => x.localeCompare(y)) }),
      },
    };
  },
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    const r = repartir(await adelantosAnteriores(tx, ctx, { bloquear: true }), args.seDeben);
    if (!r.ok) return r;
    await confirmarQueSeDeben(tx, ctx, r.deben.map((a) => a.id));
    await saldarAdelantos(tx, ctx, r.resto.map((a) => a.id), MOTIVO_DE_ANTERIORES);
    return exito({ dadosPorDescontados: r.resto.length, quedanPorDescontar: r.deben.length, porDescontarCentimos: suma(r.deben) });
  },
});
