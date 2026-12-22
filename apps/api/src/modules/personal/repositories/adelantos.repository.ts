import { and, asc, desc, eq, gte, inArray, isNull, lte, sql, type SQL } from 'drizzle-orm';
import { personalAdelantos, personalColaboradores } from '../../../db/esquema/personal.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { codificarCursorPorFecha, type CursorPorFecha } from '../domain/cursor.js';

// Repositorio de adelantos de dinero. Un adelanto nunca se edita ni se borra: se anula (la base solo deja cambiar las
// columnas de anulación). `propietario`: con alcance «propios», el usuario dueño de las filas (R4).

export type FilaDeAdelanto = typeof personalAdelantos.$inferSelect;
/** `descontadoCentimos`: lo puesto como descuento en pagos no anulados (pagados o por pagar). El saldo se calcula, no se guarda. */
export type Adelanto = FilaDeAdelanto & { colaboradorNombre: string; descontadoCentimos: number; devueltoCentimos: number };
export type DatosDeAdelanto = { numero: number; anio: number; colaboradorId: string; montoCentimos: number; fecha: string; motivo: string | null; medioDePago?: string; cuotaCentimos?: number | null };
export type FiltrosDeAdelantos = { limite: number; cursor: CursorPorFecha | null; estado: 'vigentes' | 'anulados' | 'todos'; colaboradorId?: string; desde?: string; hasta?: string };

const d = personalAdelantos;
const deEmpresa = (ctx: ContextoDeEmpresa) => eq(d.tenantId, ctx.empresaId);
const delPropietario = (propietario: string | null): SQL | undefined => (propietario === null ? undefined : eq(d.creadoPor, propietario));
const conColaborador = and(eq(personalColaboradores.tenantId, d.tenantId), eq(personalColaboradores.id, d.colaboradorId));

/** Lo descontado de cada adelanto en pagos vivos. Subconsulta: una sola verdad, sin columna que mantener. Nombres completos: la consulta siempre lleva `personal.adelantos`. */
const DESCONTADO = sql<string>`coalesce((
  select sum(pc.monto_centimos) from personal.pago_conceptos pc
  join personal.pagos pg on pg.tenant_id = pc.tenant_id and pg.id = pc.pago_id
  where pc.tenant_id = "personal"."adelantos"."tenant_id" and pc.adelanto_id = "personal"."adelantos"."id" and pg.estado <> 'anulado'), 0)::text`;

/** Lo que la persona devolvió en dinero (devoluciones no anuladas): también baja el saldo. */
const DEVUELTO = sql<string>`coalesce((
  select sum(dv.monto_centimos) from personal.adelanto_devoluciones dv
  where dv.tenant_id = "personal"."adelantos"."tenant_id" and dv.adelanto_id = "personal"."adelantos"."id" and dv.anulado_en is null), 0)::text`;

const consulta = (tx: Transaccion) =>
  tx
    .select({ fila: d, colaboradorNombre: personalColaboradores.nombre, descontado: DESCONTADO, devuelto: DEVUELTO })
    .from(d)
    .innerJoin(personalColaboradores, conColaborador);
const aplanar = (f: { fila: FilaDeAdelanto; colaboradorNombre: string; descontado: string; devuelto: string }): Adelanto => ({
  ...f.fila,
  colaboradorNombre: f.colaboradorNombre,
  descontadoCentimos: Number(f.descontado),
  devueltoCentimos: Number(f.devuelto),
});

export async function insertarAdelanto(tx: Transaccion, ctx: ContextoDeEmpresa, datos: DatosDeAdelanto): Promise<string> {
  const [fila] = await tx
    .insert(d)
    .values({ ...datos, tenantId: ctx.empresaId, creadoPor: ctx.usuarioId })
    .returning({ id: d.id });
  if (!fila) throw new Error('No se pudo guardar el adelanto.');
  return fila.id;
}

export async function verAdelanto(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, propietario: string | null): Promise<Adelanto | null> {
  const [fila] = await consulta(tx).where(and(deEmpresa(ctx), eq(d.id, id), delPropietario(propietario)));
  return fila ? aplanar(fila) : null;
}

/** Toma la fila con `for update` para que dos anulaciones a la vez se turnen. `null` si no existe o no es suya. */
export async function bloquearAdelanto(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, propietario: string | null): Promise<typeof d.$inferSelect | null> {
  const [fila] = await tx
    .select()
    .from(d)
    .where(and(deEmpresa(ctx), eq(d.id, id), delPropietario(propietario)))
    .for('update');
  return fila ?? null;
}

/** Marca como anulado un adelanto registrado. `false` si ya no estaba registrado. */
export async function anularAdelanto(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, motivo: string): Promise<boolean> {
  const filas = await tx
    .update(d)
    .set({ estado: 'anulado', anuladoEn: sql`now()`, anuladoPor: ctx.usuarioId, motivoAnulacion: motivo })
    .where(and(deEmpresa(ctx), eq(d.id, id), eq(d.estado, 'registrado')))
    .returning({ id: d.id });
  return filas.length === 1;
}

/** Orden `(fecha, id)` descendente. `limite` ya viene validado (1 a 100). */
export async function listarAdelantos(tx: Transaccion, ctx: ContextoDeEmpresa, f: FiltrosDeAdelantos, propietario: string | null): Promise<{ items: Adelanto[]; siguiente: string | null }> {
  const donde: (SQL | undefined)[] = [
    deEmpresa(ctx),
    delPropietario(propietario),
    f.estado === 'vigentes' ? eq(d.estado, 'registrado') : f.estado === 'anulados' ? eq(d.estado, 'anulado') : undefined,
    f.colaboradorId ? eq(d.colaboradorId, f.colaboradorId) : undefined,
    f.desde ? gte(d.fecha, f.desde) : undefined,
    f.hasta ? lte(d.fecha, f.hasta) : undefined,
    f.cursor ? sql`(${d.fecha}, ${d.id}) < (${f.cursor.fecha}::date, ${f.cursor.id}::uuid)` : undefined,
  ];
  const filas = await consulta(tx)
    .where(and(...donde))
    .orderBy(desc(d.fecha), desc(d.id))
    .limit(f.limite + 1);
  const pagina = filas.slice(0, f.limite).map(aplanar);
  const ultima = pagina.at(-1);
  return { items: pagina, siguiente: filas.length > f.limite && ultima ? codificarCursorPorFecha({ fecha: ultima.fecha, id: ultima.id }) : null };
}

/** Los últimos adelantos de un colaborador (para su ficha). */
export async function ultimosAdelantos(tx: Transaccion, ctx: ContextoDeEmpresa, colaboradorId: string, cuantos: number, propietario: string | null): Promise<Adelanto[]> {
  const filas = await consulta(tx)
    .where(and(deEmpresa(ctx), eq(d.colaboradorId, colaboradorId), delPropietario(propietario)))
    .orderBy(desc(d.fecha), desc(d.id))
    .limit(cuantos);
  return filas.map(aplanar);
}

// ───────── Pagos al personal (0055): saldos, saldar a mano y el paso «Adelantos anteriores» ─────────

/** Toma con `for update`, en orden de id, los adelantos indicados: dos pagos no descuentan el mismo saldo a la vez. */
export async function bloquearAdelantos(tx: Transaccion, ctx: ContextoDeEmpresa, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await tx.select({ id: d.id }).from(d).where(and(deEmpresa(ctx), inArray(d.id, [...ids]))).orderBy(asc(d.id)).for('update');
}

/** Los adelantos indicados con lo ya descontado. Léelos después de `bloquearAdelantos`. */
export async function adelantosPorId(tx: Transaccion, ctx: ContextoDeEmpresa, ids: readonly string[]): Promise<Adelanto[]> {
  if (ids.length === 0) return [];
  return (await consulta(tx).where(and(deEmpresa(ctx), inArray(d.id, [...ids])))).map(aplanar);
}

/** Adelantos vivos (ni anulados ni saldados) de una persona o de toda la empresa, del más antiguo al más nuevo. */
export async function adelantosVivos(tx: Transaccion, ctx: ContextoDeEmpresa, colaboradorId?: string): Promise<Adelanto[]> {
  const filas = await consulta(tx)
    .where(and(deEmpresa(ctx), eq(d.estado, 'registrado'), isNull(d.saldadoEn), colaboradorId ? eq(d.colaboradorId, colaboradorId) : undefined))
    .orderBy(asc(d.fecha), asc(d.id));
  return filas.map(aplanar);
}

/** Los que existían antes de Pagos y nadie ha confirmado todavía (hasta 500), del más reciente al más antiguo. */
export async function adelantosAnteriores(tx: Transaccion, ctx: ContextoDeEmpresa, opciones: { bloquear?: boolean } = {}): Promise<Adelanto[]> {
  const donde = and(deEmpresa(ctx), eq(d.estado, 'registrado'), isNull(d.saldadoEn), eq(d.anteriorSinConfirmar, true));
  if (opciones.bloquear) await tx.select({ id: d.id }).from(d).where(donde).orderBy(asc(d.id)).for('update');
  return (await consulta(tx).where(donde).orderBy(desc(d.fecha), desc(d.id)).limit(500)).map(aplanar);
}

export async function contarAdelantosAnteriores(tx: Transaccion, ctx: ContextoDeEmpresa): Promise<number> {
  const [f] = await tx.select({ n: sql<number>`count(*)::int` }).from(d).where(and(deEmpresa(ctx), eq(d.estado, 'registrado'), isNull(d.saldadoEn), eq(d.anteriorSinConfirmar, true)));
  return f?.n ?? 0;
}

/** Cierra a mano lo que falta de esos adelantos. Solo toca los vivos; devuelve cuántos cambió. */
export async function saldarAdelantos(tx: Transaccion, ctx: ContextoDeEmpresa, ids: readonly string[], motivo: string): Promise<number> {
  if (ids.length === 0) return 0;
  const filas = await tx
    .update(d)
    .set({ saldadoEn: sql`now()`, saldadoPor: ctx.usuarioId, motivoSaldado: motivo, anteriorSinConfirmar: false })
    .where(and(deEmpresa(ctx), inArray(d.id, [...ids]), eq(d.estado, 'registrado'), isNull(d.saldadoEn)))
    .returning({ id: d.id });
  return filas.length;
}

/** Deja de ser «anterior sin confirmar»: desde ahora se descuenta en los pagos. */
export async function confirmarQueSeDeben(tx: Transaccion, ctx: ContextoDeEmpresa, ids: readonly string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const filas = await tx
    .update(d)
    .set({ anteriorSinConfirmar: false })
    .where(and(deEmpresa(ctx), inArray(d.id, [...ids]), eq(d.estado, 'registrado'), isNull(d.saldadoEn), eq(d.anteriorSinConfirmar, true)))
    .returning({ id: d.id });
  return filas.length;
}

/** Cambia la cuota o la pausa de un adelanto vivo (0056). `false` si ya no estaba vivo. */
export async function ajustarAdelanto(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, cambios: { cuotaCentimos?: number | null; pausado?: boolean }): Promise<boolean> {
  const filas = await tx
    .update(d)
    .set({ ...(cambios.cuotaCentimos !== undefined && { cuotaCentimos: cambios.cuotaCentimos }), ...(cambios.pausado !== undefined && { pausado: cambios.pausado }) })
    .where(and(deEmpresa(ctx), eq(d.id, id), eq(d.estado, 'registrado'), isNull(d.saldadoEn)))
    .returning({ id: d.id });
  return filas.length === 1;
}
