import { exito, formatearSoles, rechazo, type ErrorDeRespuesta, type FilaDePagoDto } from '@capaz/shared';
import { hoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { hashCanonico } from '../../../core/herramientas/confirmacion.js';
import { definirHerramienta, type ContextoDeHerramienta } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { comprobarFechaDePago, ordenarLineas, totalesDelPago, type LineaDePago } from '../domain/pago.js';
import { textoDePeriodo } from '../domain/periodo-de-pago.js';
import { verColaborador } from '../repositories/colaboradores.repository.js';
import { bloquearPago, insertarPago, pagosPorId } from '../repositories/pagos.repository.js';
import { ID_DE_EJEMPLO, MODULO } from './comunes.js';
import { aPagoDto, sinAccesoAPagos } from './pagos-comunes.js';
import { armarPantalla } from './pagos-lectura.js';
import { comprobarAdelantos, entregarPago } from './pagos-reglas.js';

// Pagar a varios de un toque: a cada persona, lo que la pantalla ya propone (o su pago ya preparado), por su medio
// habitual. Todo o nada: si uno falla, no se paga a nadie. Nunca descuenta un adelanto anterior sin confirmar; mientras
// queden adelantos anteriores por revisar, no se puede pagar en bloque.

const error = (codigo: ErrorDeRespuesta['codigo'], mensaje: string) => ({ ok: false as const, error: { codigo, mensaje } });
const aPagar = (f: FilaDePagoDto): number => f.pago?.aPagarCentimos ?? f.propuesta?.aPagarCentimos ?? 0;

/** Las filas de las personas elegidas, ya comprobadas: existen, tienen cómo se les paga y algo por pagar. */
async function planDeVarios(tx: Transaccion, ctx: ContextoDeHerramienta, ids: readonly string[], hoy: string): Promise<{ ok: true; filas: FilaDePagoDto[]; totalCentimos: number } | ReturnType<typeof error>> {
  const pantalla = await armarPantalla(tx, ctx, hoy);
  if (pantalla.adelantosAnteriores > 0) {
    return error('conflicto', `Antes de pagar a varios revisa el paso «Adelantos anteriores»: hay ${pantalla.adelantosAnteriores} de antes de usar Pagos que nadie ha confirmado.`);
  }
  const porId = new Map(pantalla.filas.map((f) => [f.colaboradorId, f]));
  const filas: FilaDePagoDto[] = [];
  for (const id of ids) {
    const f = porId.get(id);
    if (!f) return error('no_encontrado', 'Una de las personas no existe o está archivada.');
    if (f.situacion === 'sin_acuerdo') return error('conflicto', `${f.colaboradorNombre} todavía no tiene «cómo se le paga»: fíjalo primero.`);
    // Período recortado: el monto del acuerdo no es lo que toca. Hasta que alguien lo escriba (un pago preparado), no va en bloque.
    if (f.periodoRecortado && !f.pago) {
      return error('conflicto', `A ${f.colaboradorNombre} le toca un período incompleto${f.periodo ? ` (${textoDePeriodo(f.periodo)})` : ''}: escribe cuánto le toca y págale por separado.`);
    }
    if (f.situacion === 'pagado' || (!f.propuesta && f.pago?.estado !== 'pendiente')) return error('conflicto', `${f.colaboradorNombre} ya está al día: quítalo de la lista.`);
    filas.push(f);
  }
  return { ok: true, filas, totalCentimos: filas.reduce((s, f) => s + aPagar(f), 0) };
}

/** El pago por pagar de esa fila: el que ya estaba preparado o uno nuevo con lo propuesto. Devuelve su id o el motivo del rechazo. */
async function pagoDeLaFila(tx: Transaccion, ctx: ContextoDeHerramienta, f: FilaDePagoDto): Promise<{ id: string } | { motivo: string }> {
  if (f.pago) return { id: f.pago.id };
  if (!f.propuesta || !f.periodo) return { motivo: `${f.colaboradorNombre} no tiene nada por pagar.` };
  const lineas: LineaDePago[] = f.propuesta.descuentos.filter((d) => d.montoCentimos > 0).map((d) => ({ clase: 'adelanto', montoCentimos: d.montoCentimos, descripcion: null, adelantoId: d.adelantoId }));
  const adelantos = await comprobarAdelantos(tx, ctx, f.colaboradorId, lineas, false);
  if (adelantos) return { motivo: `${f.colaboradorNombre}: ${adelantos}` };
  const datos = { colaboradorId: f.colaboradorId, periodoDesde: f.periodo.desde, periodoHasta: f.periodo.hasta, baseCentimos: f.propuesta.baseCentimos, ...totalesDelPago(f.propuesta.baseCentimos, lineas), nota: null, reemplazaA: null };
  return { id: await insertarPago(tx, ctx, datos, ordenarLineas(lineas)) };
}

export const pagosPersonalPagarVarios = definirHerramienta('pagos_personal_pagar_varios', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:pagos',
  criticidad: 'critica',
  mueveDinero: true,
  ayuda: {
    titulo: 'Pagar a varias personas de una vez',
    paraQueSirve: 'Marca como pagado, de un solo paso, lo que toca a cada persona elegida: lo que el sistema ya propone (con sus adelantos descontados) o su pago ya preparado, por el medio habitual de cada una. Si una falla, no se paga a ninguna.',
    cuandoUsarla: 'El día de pago, cuando ya revisaste la lista y solo falta marcar. Para cambiar el monto de alguien o anotar un número de operación, paga a esa persona por separado.',
    campos: [
      { nombre: 'colaboradorIds', queSeAnota: 'Las personas a pagar (hasta 100).', ejemplo: `["${ID_DE_EJEMPLO}"]` },
      { nombre: 'fecha', queSeAnota: 'Día en que se pagó (AAAA-MM-DD); no puede ser futuro (opcional: hoy).', ejemplo: '2026-12-19' },
    ],
    ejemploTecleado: 'paga a todos los de la semana',
    ejemploHablado: 'ya les pagué a todos hoy',
    erroresComunes: ['A una de las personas le toca un período incompleto: escribe cuánto le toca y págale por separado.', 'Una de las personas todavía no tiene «cómo se le paga».', 'Una de las personas ya está al día.', 'Antes de pagar a varios revisa el paso «Adelantos anteriores».', 'La confirmación venció o la lista cambió: vuelve a pedirla.'],
    relacionadas: ['pagos_personal_periodo', 'pago_personal_pagar'],
  },
  // Sin montos ni nombres: cuántos pagos.
  auditar: (a, d) => ({ entidadTipo: 'pago_al_personal', ...(d && { resumen: { pagos: d.pagos.length, pedidos: a.colaboradorIds.length } }) }),
  async resumir(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return error('sin_permiso', sinAcceso);
    const hoy = await hoyDeLaEmpresa(tx);
    const fechaOk = comprobarFechaDePago(args.fecha ?? hoy.dia, hoy.dia);
    if (!fechaOk.ok) return error('argumentos_invalidos', fechaOk.motivo);
    const plan = await planDeVarios(tx, ctx, args.colaboradorIds, hoy.dia);
    if (!plan.ok) return plan;
    return {
      ok: true,
      resumen: {
        resumen: `Marcarás como pagados ${plan.filas.length} pago(s): ${formatearSoles(plan.totalCentimos)} en total, cada uno por su medio habitual. Dinero recibirá un egreso por aprobar por cada pago.`,
        huella: hashCanonico(plan.filas.map((f) => `${f.colaboradorId}:${f.pago?.id ?? 'nuevo'}:${aPagar(f)}`).sort((x, y) => x.localeCompare(y))),
      },
    };
  },
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    const hoy = await hoyDeLaEmpresa(tx);
    const fecha = args.fecha ?? hoy.dia;
    const fechaOk = comprobarFechaDePago(fecha, hoy.dia);
    if (!fechaOk.ok) return rechazo('argumentos_invalidos', fechaOk.motivo);
    // Las personas se bloquean en orden de id: dos tandas a la vez se turnan sin abrazo mortal; el plan se arma después.
    for (const id of [...args.colaboradorIds].sort((a, b) => a.localeCompare(b))) await verColaborador(tx, ctx, id, { bloquear: true });
    const plan = await planDeVarios(tx, ctx, args.colaboradorIds, hoy.dia);
    if (!plan.ok) return plan;
    const pagados: string[] = [];
    for (const f of plan.filas) {
      const pago = await pagoDeLaFila(tx, ctx, f);
      if ('motivo' in pago) return rechazo('conflicto', pago.motivo);
      const previo = await bloquearPago(tx, ctx, pago.id);
      if (!previo || previo.estado !== 'pendiente') return rechazo('conflicto', `El pago de ${f.colaboradorNombre} cambió: vuelve a abrir la lista.`);
      const motivo = await entregarPago(tx, ctx, previo, { fecha, anio: hoy.anio, medioDePago: f.acuerdo?.medioHabitual ?? 'efectivo', numeroDeOperacion: null });
      if (motivo) return rechazo('conflicto', `${f.colaboradorNombre}: ${motivo}`);
      pagados.push(previo.id);
    }
    return exito({ pagos: (await pagosPorId(tx, ctx, pagados)).map(aPagoDto), totalCentimos: plan.totalCentimos });
  },
});
