import { exito, rechazo, type AcuerdoDePagoDto } from '@capaz/shared';
import { hoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { acuerdosDe, cerrarAcuerdoVigente, insertarAcuerdo } from '../repositories/acuerdos.repository.js';
import { verColaborador } from '../repositories/colaboradores.repository.js';
import { COLABORADOR_ID, MODULO, NO_EXISTE_COLABORADOR } from './comunes.js';
import { aAcuerdoDto, sinAccesoAPagos } from './pagos-comunes.js';

// «Cómo se le paga»: cuánto gana una persona por período, cada cuánto y por qué medio. Dato sensible: la auditoría
// guarda a quién y cada cuánto, nunca el monto.

const auditar = (_a: unknown, d: AcuerdoDePagoDto | null) => ({ entidadTipo: 'acuerdo_de_pago', entidadId: d?.id, ...(d && { resumen: { periodo: d.periodo } }) });

export const acuerdoPagoFijar = definirHerramienta('acuerdo_pago_fijar', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:pagos',
  criticidad: 'normal',
  idempotente: true,
  ayuda: {
    titulo: 'Decir cuánto gana una persona',
    paraQueSirve: 'Anota cuánto se le paga a una persona por período (semana, quincena o mes) y por qué medio suele cobrar. Si ya tenía un acuerdo, lo cierra y deja el nuevo: queda el historial de aumentos.',
    cuandoUsarla: 'La primera vez que le vas a pagar a alguien desde el sistema, o cuando le cambias el sueldo o la forma de pago.',
    campos: [
      COLABORADOR_ID,
      { nombre: 'periodo', queSeAnota: 'semanal, quincenal o mensual.', ejemplo: 'semanal' },
      { nombre: 'montoCentimos', queSeAnota: 'Lo que gana por ese período, en céntimos (sin dividir).', ejemplo: '35000' },
      { nombre: 'medioHabitual', queSeAnota: 'efectivo, yape, plin, transferencia u otro.', ejemplo: 'efectivo' },
      { nombre: 'porFaltaCentimos', queSeAnota: 'Cuánto descuentas por cada falta, en céntimos (opcional). Solo sirve para sugerir el descuento al pagar: nunca se aplica solo.', ejemplo: '5000' },
    ],
    ejemploTecleado: 'a Luis Paz le pago 350 soles a la semana en efectivo',
    ejemploHablado: 'Luis gana trescientos cincuenta soles semanales',
    erroresComunes: ['El colaborador está archivado.', 'El monto debe ser mayor que cero.', 'Los pagos y lo que gana cada persona solo los ven el dueño y los administradores.'],
    relacionadas: ['acuerdo_pago_ver', 'pagos_personal_periodo'],
  },
  auditar,
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    const colaborador = await verColaborador(tx, ctx, args.colaboradorId, { bloquear: true });
    if (!colaborador) return rechazo('no_encontrado', NO_EXISTE_COLABORADOR);
    if (colaborador.archivadoEn) return rechazo('conflicto', 'El colaborador está archivado.');
    const hoy = await hoyDeLaEmpresa(tx);
    await cerrarAcuerdoVigente(tx, ctx, colaborador.id);
    const fila = await insertarAcuerdo(tx, ctx, { colaboradorId: colaborador.id, periodo: args.periodo, montoCentimos: args.montoCentimos, medioHabitual: args.medioHabitual, vigenteDesde: hoy.dia, porFaltaCentimos: args.porFaltaCentimos ?? null });
    return exito(aAcuerdoDto(fila));
  },
});

export const acuerdoPagoVer = definirHerramienta('acuerdo_pago_ver', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:pagos',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Ver cuánto gana una persona',
    paraQueSirve: 'Muestra el acuerdo de pago vigente de una persona (monto, cada cuánto y medio) y los anteriores.',
    cuandoUsarla: 'Para saber cuánto gana alguien o desde cuándo.',
    campos: [COLABORADOR_ID],
    ejemploTecleado: 'cuánto gana Luis Paz',
    ejemploHablado: 'cuánto le pago a Luis',
    erroresComunes: ['Los pagos y lo que gana cada persona solo los ven el dueño y los administradores.'],
    relacionadas: ['acuerdo_pago_fijar'],
  },
  async ejecutar(args, ctx, tx) {
    const sinAcceso = sinAccesoAPagos(ctx);
    if (sinAcceso) return rechazo('sin_permiso', sinAcceso);
    if (!(await verColaborador(tx, ctx, args.colaboradorId))) return rechazo('no_encontrado', NO_EXISTE_COLABORADOR);
    const todos = (await acuerdosDe(tx, ctx, args.colaboradorId)).map(aAcuerdoDto);
    return exito({ vigente: todos.find((a) => a.vigente) ?? null, anteriores: todos.filter((a) => !a.vigente) });
  },
});
