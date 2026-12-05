import { exito, formatearSoles, rechazo, type ErrorDeRespuesta } from '@capaz/shared';
import { hoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { emitir } from '../../../core/eventos/emisor.js';
import { hashCanonico } from '../../../core/herramientas/confirmacion.js';
import { definirHerramienta, type ContextoDeHerramienta } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { revertirAbono, type EstadoDeDeuda } from '../domain/deuda.js';
import { anularDeuda, bloquearDeuda, guardarAbonado, verDeuda } from '../repositories/deudas.repository.js';
import { abonosDeDeuda, anularMovimiento, type MovimientoConNombres } from '../repositories/movimientos.repository.js';
import { ID_DE_EJEMPLO, MODULO, propietarioDe } from './comun.js';
import { aDeudaDto, codigoDe, codigoDeLaDeuda } from './mapeo.js';

// Anular de una vez una deuda y todos sus pagos vigentes, en una sola transacción: o sale todo o no cambia nada. Nada se
// borra: los pagos quedan en la Papelera y la deuda queda anulada (por eso esos pagos ya no se pueden restaurar).

const NO_EXISTE = 'No existe esa deuda.';

type Deuda = NonNullable<Awaited<ReturnType<typeof verDeuda>>>;
type Preparada = { ok: true; deuda: Deuda; pagos: MovimientoConNombres[] } | { ok: false; error: ErrorDeRespuesta };

/** La deuda y sus pagos vigentes. Con alcance «propios» nadie anula pagos que registró otra persona. */
async function preparar(tx: Transaccion, ctx: ContextoDeHerramienta, id: string): Promise<Preparada> {
  const propietario = propietarioDe(ctx);
  const deuda = await verDeuda(tx, ctx, id, propietario);
  if (!deuda) return rechazo('no_encontrado', NO_EXISTE);
  if (deuda.estado === 'anulada') return rechazo('conflicto', 'Esa deuda ya está anulada.');
  const pagos = (await abonosDeDeuda(tx, ctx, id)).filter((p) => p.estado === 'activo');
  if (propietario !== null && pagos.some((p) => p.creadoPor !== propietario)) return rechazo('sin_permiso', 'Esta deuda tiene pagos que registró otra persona: no puedes anularlos.');
  return { ok: true, deuda, pagos };
}

/** «BCP S/ 2,500.00 · Caja S/ 2,237.60»: cuánto se mueve en cada cuenta al anular. */
function porCuenta(pagos: readonly MovimientoConNombres[]): string {
  const sumas = new Map<string, number>();
  for (const p of pagos) sumas.set(p.cuentaNombre, (sumas.get(p.cuentaNombre) ?? 0) + p.montoCentimos);
  return [...sumas].map(([cuenta, suma]) => `${cuenta} ${formatearSoles(suma)}`).join(' · ');
}

function textoDelResumen(deuda: Deuda, pagos: readonly MovimientoConNombres[]): string {
  const clase = deuda.tipo === 'por_cobrar' ? 'por cobrar' : 'por pagar';
  const cabeza = `Anularás la deuda ${clase} ${codigoDeLaDeuda(deuda)} de ${formatearSoles(deuda.totalCentimos)}`;
  if (pagos.length === 0) return `${cabeza}. No tiene pagos. No se puede deshacer.`;
  const suma = formatearSoles(pagos.reduce((total, p) => total + p.montoCentimos, 0));
  const cuantos = pagos.length === 1 ? `su pago de ${suma}` : `sus ${pagos.length} pagos (${suma})`;
  const efecto = deuda.tipo === 'por_cobrar' ? 'Ese dinero se descontará de' : 'Ese dinero volverá a';
  return `${cabeza} junto con ${cuantos}. ${efecto}: ${porCuenta(pagos)}. No se puede deshacer: los pagos quedan en la Papelera, pero ya no se pueden restaurar.`;
}

export const deudaAnularConPagos = definirHerramienta('deuda_anular_con_pagos', {
  modulo: MODULO,
  permiso: 'registro:anular',
  criticidad: 'critica',
  ayuda: {
    titulo: 'Anular una deuda con todos sus pagos',
    paraQueSirve: 'De una sola vez anula todos los pagos vigentes de una deuda y después la deuda. No se borra nada: queda anulado con su motivo. No se puede deshacer.',
    cuandoUsarla: 'Cuando el trabajo entero se anotó mal o se anotó dos veces. Si solo está mal un pago, anula ese movimiento.',
    campos: [
      { nombre: 'id', queSeAnota: 'Identificador de la deuda.', ejemplo: ID_DE_EJEMPLO },
      { nombre: 'motivo', queSeAnota: 'Por qué se anula todo.', ejemplo: 'Se anotó dos veces' },
    ],
    ejemploTecleado: 'anular la deuda CXC-2026-0007 con todos sus pagos porque se anotó dos veces',
    ejemploHablado: 'anula todo lo de la cuenta por cobrar siete, estaba repetida',
    erroresComunes: ['Esa deuda ya está anulada.', 'Hay pagos que registró otra persona y tu acceso solo alcanza a los tuyos.', 'La confirmación venció o la deuda cambió: vuelve a pedirla.'],
    relacionadas: ['deuda_ver', 'deuda_anular', 'movimiento_anular'],
  },
  auditar: (a, d) => ({ entidadTipo: 'deuda', entidadId: a.id, resumen: d ? { codigo: d.codigo, estado: d.estado, totalCentimos: d.totalCentimos } : undefined }),
  async resumir(args, ctx, tx) {
    const p = await preparar(tx, ctx, args.id);
    if (!p.ok) return { ok: false, error: p.error };
    const huella = hashCanonico({ estado: p.deuda.estado, totalCentimos: p.deuda.totalCentimos, abonadoCentimos: p.deuda.abonadoCentimos, pagos: p.pagos.map((x) => x.id) });
    return { ok: true, resumen: { resumen: textoDelResumen(p.deuda, p.pagos), huella } };
  },
  async ejecutar(args, ctx, tx) {
    // Primero se bloquea la deuda (mismo orden que al abonar y anular): mientras tanto nadie le suma ni le quita pagos.
    if (!(await bloquearDeuda(tx, ctx, args.id, propietarioDe(ctx)))) return rechazo('no_encontrado', NO_EXISTE);
    const p = await preparar(tx, ctx, args.id);
    if (!p.ok) return p;
    let saldo = { estado: p.deuda.estado as EstadoDeDeuda, totalCentimos: p.deuda.totalCentimos, abonadoCentimos: p.deuda.abonadoCentimos };
    for (const pago of p.pagos) {
      if (!(await anularMovimiento(tx, ctx, pago.id, args.motivo))) return rechazo('conflicto', 'Un pago cambió mientras se anulaba: vuelve a intentarlo.');
      saldo = { ...saldo, ...revertirAbono(saldo, pago.montoCentimos) };
      await emitir(tx, 'movimiento.anulado', { id: pago.id, codigo: codigoDe(pago), deudaId: p.deuda.id });
    }
    if (p.pagos.length > 0) await guardarAbonado(tx, ctx, p.deuda.id, saldo.abonadoCentimos, saldo.estado);
    // Si algo quedara abonado, la deuda no se anula: se lanza para que la transacción deshaga también los pagos.
    if (!(await anularDeuda(tx, ctx, p.deuda.id, args.motivo))) throw new Error('La deuda quedó con dinero abonado sin pagos vigentes: no se anuló nada.');
    await emitir(tx, 'deuda.anulada', { id: p.deuda.id, codigo: codigoDeLaDeuda(p.deuda) });
    const final = await verDeuda(tx, ctx, p.deuda.id, null);
    if (!final) throw new Error('La deuda anulada no se pudo leer.');
    return exito(aDeudaDto(final, (await hoyDeLaEmpresa(tx)).dia));
  },
});
