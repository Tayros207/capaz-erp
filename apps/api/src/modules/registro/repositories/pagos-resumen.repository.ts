import { and, eq, inArray, sql } from 'drizzle-orm';
import type { MonedaDePago } from '@capaz/shared';
import { registroCategorias, registroMovimientos } from '../../../db/esquema/registro.js';
import { registroPagos } from '../../../db/esquema/registro-pagos.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';

// Sumas para el resumen de pagos. Solo cuentan los pagos cuyo movimiento sigue vigente: si se anuló el movimiento de un pago
// pagado, ese dinero ya no salió.

const p = registroPagos;
const m = registroMovimientos;
const k = registroCategorias;
const n = (v: unknown): number => Number(v ?? 0);

export type Suma = { cantidad: number; montoCentimos: number };
export type SumasDeUnaMoneda = { pendiente: Suma; aprobado: Suma; enLote: Suma; vencidos: Suma; pagadoHoy: Suma; pagadoEstaSemana: Suma };
const NADA: Suma = { cantidad: 0, montoCentimos: 0 };

export const sumasVacias = (): SumasDeUnaMoneda => ({ pendiente: NADA, aprobado: NADA, enLote: NADA, vencidos: NADA, pagadoHoy: NADA, pagadoEstaSemana: NADA });

/** Los pagos sin pagar por estado y los vencidos, por moneda. `hoy`: el día de la empresa (vence antes de hoy). */
async function sinPagar(tx: Transaccion, ctx: ContextoDeEmpresa, hoy: string): Promise<Map<MonedaDePago, Partial<SumasDeUnaMoneda>>> {
  const filas = await tx
    .select({
      moneda: p.moneda,
      pendientes: sql<string>`count(*) filter (where ${p.estado} = 'pendiente')`,
      pendienteMonto: sql<string>`coalesce(sum(${p.montoCentimos}) filter (where ${p.estado} = 'pendiente'), 0)`,
      aprobados: sql<string>`count(*) filter (where ${p.estado} = 'aprobado')`,
      aprobadoMonto: sql<string>`coalesce(sum(${p.montoCentimos}) filter (where ${p.estado} = 'aprobado'), 0)`,
      enLotes: sql<string>`count(*) filter (where ${p.estado} = 'en_lote')`,
      enLoteMonto: sql<string>`coalesce(sum(${p.montoCentimos}) filter (where ${p.estado} = 'en_lote'), 0)`,
      vencidos: sql<string>`count(*) filter (where ${p.venceEn} < ${hoy}::date)`,
      vencidoMonto: sql<string>`coalesce(sum(${p.montoCentimos}) filter (where ${p.venceEn} < ${hoy}::date), 0)`,
    })
    .from(p)
    .where(and(eq(p.tenantId, ctx.empresaId), inArray(p.estado, ['pendiente', 'aprobado', 'en_lote'])))
    .groupBy(p.moneda);
  return new Map(
    filas.map((f) => [
      f.moneda as MonedaDePago,
      {
        pendiente: { cantidad: n(f.pendientes), montoCentimos: n(f.pendienteMonto) },
        aprobado: { cantidad: n(f.aprobados), montoCentimos: n(f.aprobadoMonto) },
        enLote: { cantidad: n(f.enLotes), montoCentimos: n(f.enLoteMonto) },
        vencidos: { cantidad: n(f.vencidos), montoCentimos: n(f.vencidoMonto) },
      },
    ]),
  );
}

const diaDePago = (zona: string) => sql`(${p.pagadoEn} at time zone ${zona})::date`;

/** Lo pagado hoy y desde el lunes de esta semana, por moneda (día local de la empresa). */
async function pagado(tx: Transaccion, ctx: ContextoDeEmpresa, hoy: string, semanaDesde: string, zona: string): Promise<Map<MonedaDePago, Partial<SumasDeUnaMoneda>>> {
  const filas = await tx
    .select({
      moneda: p.moneda,
      hoyN: sql<string>`count(*) filter (where ${diaDePago(zona)} = ${hoy}::date)`,
      hoyMonto: sql<string>`coalesce(sum(${p.montoCentimos}) filter (where ${diaDePago(zona)} = ${hoy}::date), 0)`,
      semanaN: sql<string>`count(*)`,
      semanaMonto: sql<string>`coalesce(sum(${p.montoCentimos}), 0)`,
    })
    .from(p)
    .innerJoin(m, and(eq(m.tenantId, p.tenantId), eq(m.id, p.movimientoId)))
    .where(and(eq(p.tenantId, ctx.empresaId), eq(p.estado, 'pagado'), eq(m.estado, 'activo'), sql`${diaDePago(zona)} between ${semanaDesde}::date and ${hoy}::date`))
    .groupBy(p.moneda);
  return new Map(
    filas.map((f) => [
      f.moneda as MonedaDePago,
      { pagadoHoy: { cantidad: n(f.hoyN), montoCentimos: n(f.hoyMonto) }, pagadoEstaSemana: { cantidad: n(f.semanaN), montoCentimos: n(f.semanaMonto) } },
    ]),
  );
}

export async function sumasPorMoneda(tx: Transaccion, ctx: ContextoDeEmpresa, d: { hoy: string; semanaDesde: string; zona: string }): Promise<Map<MonedaDePago, SumasDeUnaMoneda>> {
  const a = await sinPagar(tx, ctx, d.hoy);
  const b = await pagado(tx, ctx, d.hoy, d.semanaDesde, d.zona);
  const salida = new Map<MonedaDePago, SumasDeUnaMoneda>();
  for (const moneda of new Set([...a.keys(), ...b.keys()])) salida.set(moneda, { ...sumasVacias(), ...a.get(moneda), ...b.get(moneda) });
  return salida;
}

export type GastoDeCategoria = { categoriaId: string | null; categoria: string; moneda: MonedaDePago; cantidad: number; montoCentimos: number };

/** Lo pagado entre dos días (día local de la empresa), por la categoría del movimiento del pago. */
export async function gastoPorCategoria(tx: Transaccion, ctx: ContextoDeEmpresa, d: { desde: string; hasta: string; zona: string }): Promise<GastoDeCategoria[]> {
  const filas = await tx
    .select({
      categoriaId: m.categoriaId,
      categoria: sql<string | null>`${k.nombre}`,
      moneda: p.moneda,
      cantidad: sql<string>`count(*)`,
      monto: sql<string>`coalesce(sum(${p.montoCentimos}), 0)`,
    })
    .from(p)
    .innerJoin(m, and(eq(m.tenantId, p.tenantId), eq(m.id, p.movimientoId)))
    .leftJoin(k, and(eq(k.tenantId, m.tenantId), eq(k.id, m.categoriaId)))
    .where(and(eq(p.tenantId, ctx.empresaId), eq(p.estado, 'pagado'), eq(m.estado, 'activo'), sql`${diaDePago(d.zona)} between ${d.desde}::date and ${d.hasta}::date`))
    .groupBy(m.categoriaId, k.nombre, p.moneda)
    .orderBy(sql`sum(${p.montoCentimos}) desc`, p.moneda);
  return filas.map((f) => ({ categoriaId: f.categoriaId, categoria: f.categoria ?? 'Sin categoría', moneda: f.moneda as MonedaDePago, cantidad: n(f.cantidad), montoCentimos: n(f.monto) }));
}

