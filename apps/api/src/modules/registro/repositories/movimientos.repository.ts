import { and, asc, count, desc, eq, gte, inArray, isNull, lte, notExists, or, sql, type SQL } from 'drizzle-orm';
import { alias, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { clientes } from '../../../db/esquema/core-maestros.js';
import { registroCategorias, registroCuentas, registroDeudas, registroMovimientos } from '../../../db/esquema/registro.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { codificarCursorPorFecha, type CursorPorFecha } from '../domain/cursor.js';
import { raizDeFamilia, referenciaDeCorreccion } from '../domain/correccion.js';
import { insertarLineasDeMovimiento } from './movimiento-lineas.repository.js';
import { aEntero } from './reportes.repository.js';
import type { LineaCalculada } from '@capaz/shared';

// Repositorio de movimientos de dinero. Un movimiento no se edita ni se borra: se anula (la base solo deja
// cambiar las columnas de anulación). `propietario`: con alcance «propios», el usuario dueño de las filas.

export type Movimiento = typeof registroMovimientos.$inferSelect;
/** Nombres de la cuenta, categoría y contacto y, si es un abono, los datos de su deuda (para el código y el concepto). */
type Nombres = {
  cuentaNombre: string;
  categoriaNombre: string | null;
  contactoNombre: string | null;
  deudaTipo: string | null;
  deudaAnio: number | null;
  deudaNumero: number | null;
  deudaConcepto: string | null;
  deudaOrigenTipo: string | null;
  deudaOrigenId: string | null;
};
export type MovimientoConNombres = Movimiento & Nombres;

export type DatosDeMovimiento = {
  numero: number;
  anio: number;
  tipo: 'ingreso' | 'egreso';
  fecha: string;
  montoCentimos: number;
  cuentaId: string;
  categoriaId: string | null;
  contactoId: string | null;
  medioDePago: string;
  descripcion: string | null;
  deudaId: string | null;
  sucursalId: string | null;
  origen: string;
  origenRef: string | null;
  /** Solo las correcciones lo indican: el reemplazo conserva a quien registró el original. Si no, `ctx.usuarioId`. */
  creadoPor?: string;
  /** Productos con su subtotal; se guardan junto con el movimiento (monto = suma de subtotales). */
  lineas?: readonly LineaCalculada[];
};

export type FiltrosDeMovimientos = {
  limite: number;
  cursor: CursorPorFecha | null;
  desde?: string;
  hasta?: string;
  tipo?: string;
  cuentaId?: string;
  categoriaId?: string;
  contactoId?: string;
  deudaId?: string;
  estado: 'activos' | 'anulados' | 'todos';
  /** «Por trabajo»: de cada deuda sale solo su abono más reciente dentro de los filtros (quien llama lo pide solo con `activos`). */
  agrupar?: boolean;
};
/** Los filtros sin la página: deciden qué movimientos cuentan, en el listado y en los agregados de sus deudas. */
export type CriteriosDeMovimientos = Omit<FiltrosDeMovimientos, 'limite' | 'cursor' | 'agrupar'>;

const m = registroMovimientos;
const deEmpresa = (ctx: ContextoDeEmpresa) => eq(m.tenantId, ctx.empresaId);
const delPropietario = (propietario: string | null): SQL | undefined => (propietario === null ? undefined : eq(m.creadoPor, propietario));

/** Las columnas que filtran, de la tabla o de un alias suyo (la subconsulta «Por trabajo» compara la fila con las demás). */
type ColumnasFiltrables = Record<'tenantId' | 'creadoPor' | 'fecha' | 'tipo' | 'cuentaId' | 'categoriaId' | 'contactoId' | 'deudaId' | 'estado', AnyPgColumn>;

/** Las condiciones de los filtros (todo menos el cursor), siempre dentro de la empresa y del alcance. */
function condiciones(t: ColumnasFiltrables, ctx: ContextoDeEmpresa, f: CriteriosDeMovimientos, propietario: string | null): SQL | undefined {
  return and(
    eq(t.tenantId, ctx.empresaId),
    propietario === null ? undefined : eq(t.creadoPor, propietario),
    f.desde ? gte(t.fecha, f.desde) : undefined,
    f.hasta ? lte(t.fecha, f.hasta) : undefined,
    f.tipo ? eq(t.tipo, f.tipo) : undefined,
    f.cuentaId ? eq(t.cuentaId, f.cuentaId) : undefined,
    f.categoriaId ? eq(t.categoriaId, f.categoriaId) : undefined,
    f.contactoId ? eq(t.contactoId, f.contactoId) : undefined,
    f.deudaId ? eq(t.deudaId, f.deudaId) : undefined,
    f.estado === 'activos' ? eq(t.estado, 'activo') : f.estado === 'anulados' ? eq(t.estado, 'anulado') : undefined,
  );
}

const posterior = alias(registroMovimientos, 'posterior');

/**
 * «Por trabajo»: la fila no es abono, o es el abono más reciente `(fecha, id)` de su deuda entre los que cumplen los mismos
 * filtros. No depende del cursor: cada deuda sale una sola vez en todo el listado y el orden de las páginas no cambia.
 */
function ultimoDeSuDeuda(tx: Transaccion, ctx: ContextoDeEmpresa, f: CriteriosDeMovimientos, propietario: string | null): SQL | undefined {
  const otroMasReciente = tx
    .select({ uno: sql`1` })
    .from(posterior)
    .where(and(condiciones(posterior, ctx, f, propietario), eq(posterior.deudaId, m.deudaId), sql`(${posterior.fecha}, ${posterior.id}) > (${m.fecha}, ${m.id})`));
  return or(isNull(m.deudaId), notExists(otroMasReciente));
}

/**
 * El movimiento con los nombres de su cuenta, categoría y contacto y, si es un abono, el código y concepto de su deuda
 * (uniones siempre dentro de la misma empresa). La deuda se ve aunque la haya anotado otra persona: el abono es parte de ella.
 */
function conNombres(tx: Transaccion) {
  return tx
    .select({
      fila: m,
      cuentaNombre: registroCuentas.nombre,
      categoriaNombre: registroCategorias.nombre,
      contactoNombre: clientes.nombre,
      deudaTipo: registroDeudas.tipo,
      deudaAnio: registroDeudas.anio,
      deudaNumero: registroDeudas.numero,
      deudaConcepto: registroDeudas.concepto,
      deudaOrigenTipo: registroDeudas.origenTipo,
      deudaOrigenId: registroDeudas.origenId,
    })
    .from(m)
    .innerJoin(registroCuentas, and(eq(registroCuentas.tenantId, m.tenantId), eq(registroCuentas.id, m.cuentaId)))
    .leftJoin(registroCategorias, and(eq(registroCategorias.tenantId, m.tenantId), eq(registroCategorias.id, m.categoriaId)))
    .leftJoin(clientes, and(eq(clientes.tenantId, m.tenantId), eq(clientes.id, m.contactoId)))
    .leftJoin(registroDeudas, and(eq(registroDeudas.tenantId, m.tenantId), eq(registroDeudas.id, m.deudaId)));
}
type FilaConNombres = { fila: Movimiento } & Nombres;
const aplanar = ({ fila, ...nombres }: FilaConNombres): MovimientoConNombres => ({ ...fila, ...nombres });

export async function insertarMovimiento(tx: Transaccion, ctx: ContextoDeEmpresa, datos: DatosDeMovimiento): Promise<string> {
  const { lineas, ...columnas } = datos;
  const [fila] = await tx
    .insert(m)
    .values({ ...columnas, tenantId: ctx.empresaId, creadoPor: columnas.creadoPor ?? ctx.usuarioId })
    .returning({ id: m.id });
  if (!fila) throw new Error('No se pudo guardar el movimiento.');
  await insertarLineasDeMovimiento(tx, ctx, fila.id, lineas ?? []);
  return fila.id;
}

export async function verMovimiento(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, propietario: string | null): Promise<MovimientoConNombres | null> {
  const [fila] = await conNombres(tx).where(and(deEmpresa(ctx), eq(m.id, id), delPropietario(propietario)));
  return fila ? aplanar(fila) : null;
}

/** Orden `(fecha, id)` descendente. `limite` ya viene validado (1 a 100). */
export async function listarMovimientos(
  tx: Transaccion,
  ctx: ContextoDeEmpresa,
  f: FiltrosDeMovimientos,
  propietario: string | null,
): Promise<{ items: MovimientoConNombres[]; siguiente: string | null }> {
  const filas = await conNombres(tx)
    .where(
      and(
        condiciones(m, ctx, f, propietario),
        f.agrupar ? ultimoDeSuDeuda(tx, ctx, f, propietario) : undefined,
        f.cursor ? sql`(${m.fecha}, ${m.id}) < (${f.cursor.fecha}::date, ${f.cursor.id}::uuid)` : undefined,
      ),
    )
    .orderBy(desc(m.fecha), desc(m.id))
    .limit(f.limite + 1);
  const pagina = filas.slice(0, f.limite).map(aplanar);
  const ultima = pagina.at(-1);
  return { items: pagina, siguiente: filas.length > f.limite && ultima ? codificarCursorPorFecha({ fecha: ultima.fecha, id: ultima.id }) : null };
}

export type AgregadoDeDeuda = {
  deudaId: string;
  tipo: string;
  pagos: number;
  sumaCentimos: number;
  pagosEnTotal: number;
  cuentas: string[];
  medios: string[];
  /** `null` si la persona no puede ver la deuda (alcance «propios» y la anotó otra persona). */
  totalCentimos: number | null;
  saldoCentimos: number | null;
};

/**
 * Lo que juntan las filas «Por trabajo» de una página, en UNA consulta: por deuda, sus abonos vigentes dentro de los mismos
 * filtros y alcance (cuántos, suma, cuentas y medios), cuántos vigentes puede ver la persona sin filtros y el total y saldo.
 * Con alcance «propios» ve sus abonos y, si la deuda la anotó ella, todos los de la deuda (igual que en `deuda_ver`).
 */
export async function agregadosDeDeudas(
  tx: Transaccion,
  ctx: ContextoDeEmpresa,
  deudaIds: readonly string[],
  f: CriteriosDeMovimientos,
  propietario: string | null,
): Promise<AgregadoDeDeuda[]> {
  if (deudaIds.length === 0) return [];
  const d = registroDeudas;
  const dentro = condiciones(m, ctx, { ...f, estado: 'activos' }, propietario);
  const visible = propietario === null ? sql`true` : or(eq(m.creadoPor, propietario), eq(d.creadoPor, propietario));
  const filas = await tx
    .select({
      deudaId: d.id,
      tipo: d.tipo,
      total: d.totalCentimos,
      abonado: d.abonadoCentimos,
      creadoPor: d.creadoPor,
      pagos: sql<string>`count(*) filter (where ${dentro})`,
      suma: sql<string>`coalesce(sum(${m.montoCentimos}) filter (where ${dentro}), 0)::bigint`,
      pagosEnTotal: sql<string>`count(*) filter (where ${visible})`,
      cuentas: sql<string[]>`coalesce(array_agg(distinct ${registroCuentas.nombre} order by ${registroCuentas.nombre}) filter (where ${dentro}), '{}')::text[]`,
      medios: sql<string[]>`coalesce(array_agg(distinct ${m.medioDePago} order by ${m.medioDePago}) filter (where ${dentro}), '{}')::text[]`,
    })
    .from(m)
    .innerJoin(d, and(eq(d.tenantId, m.tenantId), eq(d.id, m.deudaId)))
    .innerJoin(registroCuentas, and(eq(registroCuentas.tenantId, m.tenantId), eq(registroCuentas.id, m.cuentaId)))
    .where(and(deEmpresa(ctx), inArray(m.deudaId, [...deudaIds]), eq(m.estado, 'activo')))
    .groupBy(d.id, d.tipo, d.totalCentimos, d.abonadoCentimos, d.creadoPor);
  return filas.map((x) => {
    const puedeVerla = propietario === null || x.creadoPor === propietario;
    return {
      deudaId: x.deudaId,
      tipo: x.tipo,
      pagos: aEntero(x.pagos),
      sumaCentimos: aEntero(x.suma),
      pagosEnTotal: aEntero(x.pagosEnTotal),
      cuentas: x.cuentas,
      medios: x.medios,
      totalCentimos: puedeVerla ? x.total : null,
      saldoCentimos: puedeVerla ? x.total - x.abonado : null,
    };
  });
}

/** Los abonos de una deuda (vivos y anulados), del más antiguo al más reciente. */
export async function abonosDeDeuda(tx: Transaccion, ctx: ContextoDeEmpresa, deudaId: string): Promise<MovimientoConNombres[]> {
  const filas = await conNombres(tx)
    .where(and(deEmpresa(ctx), eq(m.deudaId, deudaId)))
    .orderBy(asc(m.fecha), asc(m.id));
  return filas.map(aplanar);
}

export async function contarAbonosVivos(tx: Transaccion, ctx: ContextoDeEmpresa, deudaId: string): Promise<number> {
  const [fila] = await tx
    .select({ n: count() })
    .from(m)
    .where(and(deEmpresa(ctx), eq(m.deudaId, deudaId), eq(m.estado, 'activo')));
  return fila?.n ?? 0;
}

/** Toma la fila con `for update` para que dos anulaciones a la vez se turnen. `null` si no existe o no es suya. */
export async function bloquearMovimiento(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, propietario: string | null): Promise<Movimiento | null> {
  const [fila] = await tx
    .select()
    .from(m)
    .where(and(deEmpresa(ctx), eq(m.id, id), delPropietario(propietario)))
    .for('update');
  return fila ?? null;
}

/** Marca como anulado un movimiento activo. `false` si ya no estaba activo. */
export async function anularMovimiento(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, motivo: string): Promise<boolean> {
  const filas = await tx
    .update(m)
    .set({ estado: 'anulado', anuladoEn: sql`now()`, anuladoPor: ctx.usuarioId, motivoAnulacion: motivo })
    .where(and(deEmpresa(ctx), eq(m.id, id), eq(m.estado, 'activo')))
    .returning({ id: m.id });
  return filas.length === 1;
}

/** El contacto existe en esta empresa y no fue fusionado en otro. */
export async function existeContacto(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<boolean> {
  const [fila] = await tx
    .select({ id: clientes.id })
    .from(clientes)
    .where(and(eq(clientes.tenantId, ctx.empresaId), eq(clientes.id, id), isNull(clientes.fusionadoEn)));
  return fila !== undefined;
}

/**
 * Las patas de una transferencia (egreso e ingreso), tomadas con `for update` en orden de id: quien anula una pata
 * y quien anula la otra pasan por el mismo orden y se turnan sin interbloqueo.
 */
export async function bloquearPatasDeTransferencia(tx: Transaccion, ctx: ContextoDeEmpresa, referencia: string): Promise<Movimiento[]> {
  return tx
    .select()
    .from(m)
    .where(and(deEmpresa(ctx), eq(m.origenRef, referencia)))
    .orderBy(asc(m.id))
    .for('update');
}

/** Las dos patas de una transferencia (sin bloquear), con sus nombres, en orden de id. */
export async function patasDeTransferencia(tx: Transaccion, ctx: ContextoDeEmpresa, referencia: string): Promise<MovimientoConNombres[]> {
  const filas = await conNombres(tx)
    .where(and(deEmpresa(ctx), eq(m.origenRef, referencia)))
    .orderBy(asc(m.id));
  return filas.map(aplanar);
}

/** Cuántos movimientos vivos y sueltos (sin deuda) de ese contacto y tipo usan cada categoría viva. Solo lee. */
export async function categoriasUsadasConContacto(
  tx: Transaccion,
  ctx: ContextoDeEmpresa,
  contactoId: string,
  tipo: string,
): Promise<Array<{ categoriaId: string; veces: number }>> {
  const filas = await tx
    .select({ categoriaId: m.categoriaId, veces: count() })
    .from(m)
    .innerJoin(registroCategorias, and(eq(registroCategorias.tenantId, m.tenantId), eq(registroCategorias.id, m.categoriaId)))
    .where(and(deEmpresa(ctx), eq(m.contactoId, contactoId), eq(m.tipo, tipo), eq(m.estado, 'activo'), isNull(m.deudaId), isNull(registroCategorias.archivadoEn)))
    .groupBy(m.categoriaId);
  return filas.flatMap((f) => (f.categoriaId ? [{ categoriaId: f.categoriaId, veces: f.veces }] : []));
}

// Cadenas de correcciones: la raíz (el primer original) y todos sus reemplazos llevan `correccion:<id de la raíz>` en
// `origen_ref`. A lo sumo un movimiento de la cadena está activo.

const deLaFamilia = (ctx: ContextoDeEmpresa, raizId: string): SQL | undefined =>
  and(deEmpresa(ctx), or(eq(m.id, raizId), eq(m.origenRef, referenciaDeCorreccion(raizId))));

/** Toma toda la cadena con `for update`, en orden de id: dos operaciones sobre la misma cadena se turnan sin interbloqueo. */
export async function bloquearFamiliaDeCorreccion(tx: Transaccion, ctx: ContextoDeEmpresa, raizId: string): Promise<Movimiento[]> {
  return tx.select().from(m).where(deLaFamilia(ctx, raizId)).orderBy(asc(m.id)).for('update');
}

export type VersionVigente = { id: string; anio: number; numero: number };

/** El movimiento activo de la cadena, si lo hay. Léelo después de bloquear: así ve lo que otra transacción dejó. */
export async function vigenteDeFamilia(tx: Transaccion, ctx: ContextoDeEmpresa, raizId: string): Promise<VersionVigente | null> {
  const [fila] = await tx
    .select({ id: m.id, anio: m.anio, numero: m.numero })
    .from(m)
    .where(and(deLaFamilia(ctx, raizId), eq(m.estado, 'activo')));
  return fila ?? null;
}

/**
 * El movimiento ACTIVO que nació de esa referencia de otro módulo (`adelanto:<id>`, `pago_personal:<id>`), aunque después
 * se haya corregido (la corrección anula el original y deja otro en su cadena). `null` si no hay ninguno vivo.
 */
export async function movimientoVivoDeOrigen(tx: Transaccion, ctx: ContextoDeEmpresa, origenRef: string): Promise<VersionVigente | null> {
  const raices = await tx.select({ id: m.id }).from(m).where(and(deEmpresa(ctx), eq(m.origenRef, origenRef))).orderBy(asc(m.id));
  for (const raiz of raices) {
    const vivo = await vigenteDeFamilia(tx, ctx, raiz.id);
    if (vivo) return vivo;
  }
  return null;
}

/** La versión vigente de cada cadena (clave: id de la raíz), para marcar los anulados de una página. */
export async function vigentesDeFamilias(tx: Transaccion, ctx: ContextoDeEmpresa, raices: readonly string[]): Promise<Map<string, VersionVigente>> {
  const vigentes = new Map<string, VersionVigente>();
  if (raices.length === 0) return vigentes;
  const filas = await tx
    .select({ id: m.id, anio: m.anio, numero: m.numero, origenRef: m.origenRef })
    .from(m)
    .where(and(deEmpresa(ctx), eq(m.estado, 'activo'), or(inArray(m.id, [...raices]), inArray(m.origenRef, raices.map(referenciaDeCorreccion)))));
  for (const f of filas) vigentes.set(raizDeFamilia(f), { id: f.id, anio: f.anio, numero: f.numero });
  return vigentes;
}

/** Devuelve a activo un movimiento anulado (la base solo deja cambiar las columnas de anulación). `false` si ya no estaba anulado. */
export async function restaurarMovimiento(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<boolean> {
  const filas = await tx
    .update(m)
    .set({ estado: 'activo', anuladoEn: null, anuladoPor: null, motivoAnulacion: null })
    .where(and(deEmpresa(ctx), eq(m.id, id), eq(m.estado, 'anulado')))
    .returning({ id: m.id });
  return filas.length === 1;
}
