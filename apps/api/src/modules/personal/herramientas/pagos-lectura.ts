import { exito, rechazo, type FilaDePagoDto, type PagosDelPeriodoDto, type PeriodoDePago } from '@capaz/shared';
import { hoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { definirHerramienta, type ContextoDeHerramienta } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { decodificarCursorPorFecha } from '../domain/cursor.js';
import { calcularFila, compararFilas, type PagoVivo } from '../domain/filas-de-pago.js';
import { esDescontable, saldoDeAdelanto } from '../domain/pago.js';
import { coberturaDePagos, sumarDias } from '../domain/periodo-de-pago.js';
import { acuerdosVigentes, controlDesdePorColaborador } from '../repositories/acuerdos.repository.js';
import { adelantosVivos, contarAdelantosAnteriores, type Adelanto } from '../repositories/adelantos.repository.js';
import { marcasEntre } from '../repositories/asistencias.repository.js';
import { colaboradoresActivos } from '../repositories/colaboradores.repository.js';
import { listarPagos, pagosVivosDesde, periodosPagadosDesde, ultimoPagadoHasta, type Pago } from '../repositories/pagos.repository.js';
import { ID_DE_EJEMPLO, MODULO } from './comunes.js';
import { datosDeSaldo } from './mapeo.js';
import { aAcuerdoDto, aDescuentoDto, aPagoDto, responderPago, sinAccesoAPagos } from './pagos-comunes.js';

// Pagos al personal, lectura: la pantalla de pagar, un pago y el historial. Solo dueño y administradores.

/** Hasta dónde hacia atrás se miran pagos y marcas para armar la pantalla (cubre un mes y su anterior). */
const DIAS_DE_VENTANA = 70;
/** Hasta dónde hacia atrás se buscan huecos entre los períodos pagados (un pago viejo que se anuló vuelve a tocar). */
const DIAS_DE_COBERTURA = 400;

const agrupar = <T>(filas: readonly T[], clave: (f: T) => string): Map<string, T[]> => {
  const mapa = new Map<string, T[]>();
  for (const f of filas) mapa.set(clave(f), [...(mapa.get(clave(f)) ?? []), f]);
  return mapa;
};

const aPagoVivo = (p: Pago): PagoVivo => ({ id: p.id, estado: p.estado as PagoVivo['estado'], periodoDesde: p.periodoDesde, periodoHasta: p.periodoHasta, aPagarCentimos: p.aPagarCentimos });

/** Lee todo lo de la empresa de una vez (sin una consulta por persona) y arma una fila por colaborador activo. */
export async function armarPantalla(tx: Transaccion, ctx: ContextoDeHerramienta, hoy: string): Promise<PagosDelPeriodoDto> {
  const desde = sumarDias(hoy, -DIAS_DE_VENTANA);
  const personas = await colaboradoresActivos(tx, ctx);
  const acuerdos = await acuerdosVigentes(tx, ctx);
  const control = await controlDesdePorColaborador(tx, ctx);
  const ultimos = await ultimoPagadoHasta(tx, ctx);
  const todos = await pagosVivosDesde(tx, ctx, desde);
  // Los pagos sueltos no deciden a quién toca pagar: van aparte.
  const pagos = todos.filter((p) => p.tipo === 'periodo');
  const pagosDe = agrupar(pagos, (p) => p.colaboradorId);
  const adelantosDe = agrupar((await adelantosVivos(tx, ctx)).filter((a) => esDescontable(datosDeSaldo(a))), (a) => a.colaboradorId);
  const marcasDe = agrupar(await marcasEntre(tx, ctx, desde, hoy), (m) => m.colaboradorId);
  const pagoPorId = new Map(pagos.map((p) => [p.id, p]));
  const ventanaDesde = sumarDias(hoy, -DIAS_DE_COBERTURA);
  const pagadosDe = agrupar(await periodosPagadosDesde(tx, ctx, ventanaDesde), (p) => p.colaboradorId);

  const filas: FilaDePagoDto[] = personas.map((persona) => {
    const acuerdo = acuerdos.get(persona.id) ?? null;
    const susAdelantos = adelantosDe.get(persona.id) ?? [];
    const adelantoPorId = new Map<string, Adelanto>(susAdelantos.map((a) => [a.id, a]));
    const controlDesde = control.get(persona.id) ?? null;
    const cobertura = controlDesde ? coberturaDePagos({ controlDesde, ventanaDesde, pagados: pagadosDe.get(persona.id) ?? [], ultimoPagadoHasta: ultimos.get(persona.id) ?? null }) : null;
    const f = calcularFila({
      hoy,
      acuerdo: acuerdo && { periodo: acuerdo.periodo as PeriodoDePago, montoCentimos: acuerdo.montoCentimos, porFaltaCentimos: acuerdo.porFaltaCentimos },
      controlDesde,
      ultimoPagadoHasta: cobertura?.pagadoHasta ?? null,
      siguientePagadoDesde: cobertura?.siguientePagadoDesde ?? null,
      pagos: (pagosDe.get(persona.id) ?? []).map(aPagoVivo),
      adelantos: susAdelantos.map((a) => ({ id: a.id, fecha: a.fecha, saldoCentimos: saldoDeAdelanto(datosDeSaldo(a)), cuotaCentimos: a.cuotaCentimos, pausado: a.pausado })),
      marcas: marcasDe.get(persona.id) ?? [],
    });
    const pago = f.pagoId ? pagoPorId.get(f.pagoId) : undefined;
    return {
      colaboradorId: persona.id,
      colaboradorNombre: persona.nombre,
      cargo: persona.cargo,
      acuerdo: acuerdo && aAcuerdoDto(acuerdo),
      periodo: f.periodo,
      situacion: f.situacion,
      pago: pago ? aPagoDto(pago) : null,
      propuesta: f.propuesta && { ...f.propuesta, descuentos: f.propuesta.descuentos.map((d) => aDescuentoDto(adelantoPorId.get(d.id)!, d)) },
      adelantos: f.adelantos.map((d) => aDescuentoDto(adelantoPorId.get(d.id)!, d)),
      asistencia: f.asistencia,
      faltaSugerida: f.faltaSugerida,
      periodoRecortado: f.periodoRecortado,
    };
  });
  const porPagar = filas.filter((f) => f.situacion === 'por_pagar' || f.situacion === 'atrasado');
  return {
    hoy,
    adelantosAnteriores: await contarAdelantosAnteriores(tx, ctx),
    // De un período recortado sin monto escrito se cuenta la persona, no un monto que nadie ha decidido (no trae propuesta).
    porPagar: { personas: porPagar.length, totalCentimos: porPagar.reduce((s, f) => s + (f.pago?.aPagarCentimos ?? f.propuesta?.aPagarCentimos ?? 0), 0) },
    filas: filas.sort((a, b) => compararFilas({ situacion: a.situacion, nombre: a.colaboradorNombre }, { situacion: b.situacion, nombre: b.colaboradorNombre })),
    sueltosPorPagar: todos.filter((p) => p.tipo === 'suelto' && p.estado === 'pendiente').map(aPagoDto),
  };
}

export const pagosPersonalPeriodo = definirHerramienta('pagos_personal_periodo', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:pagos',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'A quién toca pagar',
    paraQueSirve: 'Muestra, por cada persona activa, el período que toca pagarle, lo que le toca, sus adelantos ya descontados y cuánto hay que entregarle; o su último pago si está al día. Suma cuántas personas y cuánto dinero falta pagar. Si a alguien le toca un período incompleto (se cambió cada cuánto se le paga, o un pago cortó el período), lo marca y no propone monto: hay que escribir cuánto le toca por esos días.',
    cuandoUsarla: 'El día de pago, o para saber a quién se le debe.',
    campos: [{ nombre: 'fecha', queSeAnota: 'Día de referencia (por defecto, hoy).', ejemplo: '2026-12-19' }],
    ejemploTecleado: 'a quién toca pagarle esta semana',
    ejemploHablado: 'cuánto tengo que pagar al personal',
    erroresComunes: ['Los pagos y lo que gana cada persona solo los ven el dueño y los administradores.'],
    relacionadas: ['pago_personal_preparar', 'pago_personal_pagar', 'acuerdo_pago_fijar'],
  },
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    return exito(await armarPantalla(tx, ctx, args.fecha ?? (await hoyDeLaEmpresa(tx)).dia));
  },
});

export const pagoPersonalVer = definirHerramienta('pago_personal_ver', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:pagos',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Ver un pago al personal',
    paraQueSirve: 'Muestra un pago con su cuenta completa: lo que le tocaba, extras, descuentos, lo entregado, cuándo y por qué medio, y cuánto le queda por descontar de cada adelanto.',
    cuandoUsarla: 'Para revisar un pago o sacar su constancia.',
    campos: [{ nombre: 'id', queSeAnota: 'Identificador del pago.', ejemplo: ID_DE_EJEMPLO }],
    ejemploTecleado: 'ver el pago PP-2026-0003',
    ejemploHablado: 'muéstrame el pago tres',
    erroresComunes: ['No existe ese pago.'],
    relacionadas: ['pagos_personal_listar', 'pago_personal_anular'],
  },
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    return sinAcceso ? rechazo('sin_permiso', sinAcceso) : responderPago(tx, ctx, args.id);
  },
});

export const pagosPersonalListar = definirHerramienta('pagos_personal_listar', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:pagos',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Historial de pagos al personal',
    paraQueSirve: 'Lista los pagos del más reciente al más antiguo, por páginas. Sin filtro trae los pagados; también los por pagar, los anulados o todos, de una persona o de un rango de fechas.',
    cuandoUsarla: 'Para ver qué se le pagó a alguien o cuánto se pagó en un mes.',
    campos: [
      { nombre: 'estado', queSeAnota: 'pagados, por_pagar, anulados o todos.', ejemplo: 'pagados' },
      { nombre: 'colaboradorId', queSeAnota: 'Solo los de esa persona (opcional).', ejemplo: ID_DE_EJEMPLO },
      { nombre: 'desde', queSeAnota: 'Períodos que terminan desde ese día (opcional).', ejemplo: '2026-12-01' },
      { nombre: 'hasta', queSeAnota: 'Períodos que terminan hasta ese día (opcional).', ejemplo: '2026-12-31' },
    ],
    ejemploTecleado: 'pagos de diciembre a Rosa Mamani',
    ejemploHablado: 'qué le he pagado a Rosa este mes',
    erroresComunes: ['El período empieza antes de terminar.', 'El cursor de la página no es válido: vuelve a empezar desde la primera.'],
    relacionadas: ['pago_personal_ver', 'pagos_personal_periodo'],
  },
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    const cursor = args.cursor === undefined ? null : decodificarCursorPorFecha(args.cursor);
    if (args.cursor !== undefined && !cursor) return rechazo('argumentos_invalidos', 'El cursor no es válido.');
    const r = await listarPagos(tx, ctx, { limite: args.limite, cursor, estado: args.estado, colaboradorId: args.colaboradorId, desde: args.desde, hasta: args.hasta });
    return exito({ items: r.items.map(aPagoDto), siguiente: r.siguiente });
  },
});
