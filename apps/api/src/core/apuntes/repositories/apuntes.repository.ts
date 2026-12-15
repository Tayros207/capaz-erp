import { and, asc, eq, getTableColumns, gte, lte, or, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { AccionDeApunte, EnlaceDeApunte, PasoDeApunte } from '@capaz/shared';
import { apuntes } from '../../../db/esquema/core-apuntes.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { PASO_DE_POSICION, posicionEntre } from '../domain/posicion.js';

// Repositorio de apuntes: recibe la transacción de `conEmpresa` (RLS aísla; el `where` por empresa es defensa en profundidad).

const nombreDe = (usuario: AnyPgColumn) => sql<string | null>`(select m.nombre from core.v_miembros m where m.usuario_id = ${usuario})`;
const columnas = {
  ...getTableColumns(apuntes),
  responsableNombre: nombreDe(apuntes.responsableId),
  creadoPorNombre: nombreDe(apuntes.creadoPor),
};
export type Apunte = Omit<typeof apuntes.$inferSelect, 'pasos'> & { pasos: PasoDeApunte[]; responsableNombre: string | null; creadoPorNombre: string | null };

const deEmpresa = (ctx: ContextoDeEmpresa) => eq(apuntes.tenantId, ctx.empresaId);
const vivo = sql`${apuntes.archivadoEn} is null`;
/** Los de un día (`null` = sin fecha), sin archivar. */
const deColumna = (ctx: ContextoDeEmpresa, dia: string | null) => and(deEmpresa(ctx), vivo, dia === null ? sql`${apuntes.dia} is null` : eq(apuntes.dia, dia));

/** Serializa las operaciones en bloque sobre los apuntes de una empresa (pasar a mañana, renumerar). */
export async function bloquearApuntes(tx: Transaccion, ctx: ContextoDeEmpresa): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'core.apuntes:' + ctx.empresaId}))`);
}

/** `bloquear` toma la fila con `for update` antes de leerla: dos cambios al mismo apunte se turnan. */
export async function verApunte(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, opciones: { bloquear?: boolean } = {}): Promise<Apunte | null> {
  const donde = and(deEmpresa(ctx), eq(apuntes.id, id));
  if (opciones.bloquear) {
    const tomada = await tx.select({ id: apuntes.id }).from(apuntes).where(donde).for('update');
    if (tomada.length === 0) return null;
  }
  const [fila] = await tx.select(columnas).from(apuntes).where(donde);
  return (fila as Apunte | undefined) ?? null;
}

export type DatosDeApunte = {
  titulo: string;
  detalle: string | null;
  dia: string | null;
  responsableId: string | null;
  etiqueta: string | null;
  pasos: PasoDeApunte[];
  enlace: EnlaceDeApunte | null;
  posicion: number;
};

export async function insertarApunte(tx: Transaccion, ctx: ContextoDeEmpresa, d: DatosDeApunte): Promise<string> {
  const { enlace, ...resto } = d;
  const [fila] = await tx
    .insert(apuntes)
    .values({ ...resto, enlaceTipo: enlace?.tipo ?? null, enlaceId: enlace?.id ?? null, tenantId: ctx.empresaId, creadoPor: ctx.usuarioId })
    .returning({ id: apuntes.id });
  return fila!.id;
}

export type CambiosDeApunte = Partial<Omit<DatosDeApunte, 'enlace'>> & { enlace?: EnlaceDeApunte | null; hecho?: boolean; archivar?: boolean };

/** Aplica los cambios a un apunte ya comprobado (y bloqueado) por la herramienta. */
export async function actualizarApunte(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, cambios: CambiosDeApunte): Promise<void> {
  const { enlace, hecho, archivar, ...campos } = cambios;
  const r = await tx
    .update(apuntes)
    .set({
      ...campos,
      ...(enlace !== undefined && { enlaceTipo: enlace?.tipo ?? null, enlaceId: enlace?.id ?? null }),
      ...(hecho !== undefined && { hechoEn: hecho ? sql`now()` : null, hechoPor: hecho ? ctx.usuarioId : null }),
      ...(archivar && { archivadoEn: sql`now()`, archivadoPor: ctx.usuarioId }),
    })
    .where(and(deEmpresa(ctx), eq(apuntes.id, id)))
    .returning({ id: apuntes.id });
  if (r.length !== 1) throw new Error('No se pudo actualizar el apunte.');
}

/** ¿Es miembro de la empresa? Por la vista `core.v_miembros`, como `miembros_listar`. */
export async function esMiembro(tx: Transaccion, usuarioId: string): Promise<boolean> {
  const r = await tx.execute(sql`select 1 from core.v_miembros where usuario_id = ${usuarioId} limit 1`);
  return r.rows.length > 0;
}

// --- Lugar dentro de un día ---

/** La posición del último apunte del día, o `null` si está vacío. `sin` deja fuera al apunte que se mueve. */
async function ultimaPosicion(tx: Transaccion, ctx: ContextoDeEmpresa, dia: string | null, sin?: string): Promise<number | null> {
  const [f] = await tx
    .select({ p: sql<number | null>`max(${apuntes.posicion})` })
    .from(apuntes)
    .where(and(deColumna(ctx, dia), sin ? sql`${apuntes.id} <> ${sin}` : undefined));
  return f?.p ?? null;
}

/** El lugar al final del día: un paso después del último. */
export async function posicionAlFinal(tx: Transaccion, ctx: ContextoDeEmpresa, dia: string | null, sin?: string): Promise<number> {
  return posicionEntre(await ultimaPosicion(tx, ctx, dia, sin), null)!;
}

/** Vuelve a numerar el día entero (1024, 2048…) respetando su orden. Solo cuando ya no cabe un número entre dos vecinas. */
export async function renumerarDia(tx: Transaccion, ctx: ContextoDeEmpresa, dia: string | null): Promise<void> {
  await tx.execute(sql`
    update core.apuntes a set posicion = r.n * ${PASO_DE_POSICION}
      from (select id, row_number() over (order by posicion, id) as n from core.apuntes
             where tenant_id = ${ctx.empresaId} and archivado_en is null and dia is not distinct from ${dia}::date) r
     where a.tenant_id = ${ctx.empresaId} and a.id = r.id`);
}

type Vecina = { id: string; dia: string | null; posicion: number; archivada: boolean };

async function vecina(tx: Transaccion, ctx: ContextoDeEmpresa, id: string): Promise<Vecina | null> {
  const [f] = await tx.select({ id: apuntes.id, dia: apuntes.dia, posicion: apuntes.posicion, archivadoEn: apuntes.archivadoEn }).from(apuntes).where(and(deEmpresa(ctx), eq(apuntes.id, id)));
  return f ? { id: f.id, dia: f.dia, posicion: f.posicion, archivada: f.archivadoEn !== null } : null;
}

/** El vecino más cercano del día por un lado de una posición. */
async function vecinoMasCercano(tx: Transaccion, ctx: ContextoDeEmpresa, dia: string | null, lado: 'antes' | 'despues', desde: number, sin: string): Promise<number | null> {
  const [f] = await tx
    .select({ p: apuntes.posicion })
    .from(apuntes)
    .where(and(deColumna(ctx, dia), sql`${apuntes.id} <> ${sin}`, lado === 'antes' ? sql`${apuntes.posicion} < ${desde}` : sql`${apuntes.posicion} > ${desde}`))
    .orderBy(lado === 'antes' ? sql`${apuntes.posicion} desc` : asc(apuntes.posicion))
    .limit(1);
  return f?.p ?? null;
}

export type LugarPedido = { despuesDeId?: string | undefined; antesDeId?: string | undefined };

/**
 * La posición de un apunte que se pone en `dia` junto a las vecinas que dice quien lo mueve. Con una sola vecina, la otra se
 * busca en el día (así no hace falta que quien mueve conozca toda la lista). Sin ninguna, al final. Si entre las dos vecinas ya
 * no cabe un número, se vuelve a numerar el día y se calcula otra vez. `motivo` si una vecina no existe o no está en ese día.
 */
export async function posicionJunto(tx: Transaccion, ctx: ContextoDeEmpresa, id: string, dia: string | null, lugar: LugarPedido): Promise<{ posicion: number } | { motivo: string }> {
  if (!lugar.despuesDeId && !lugar.antesDeId) return { posicion: await posicionAlFinal(tx, ctx, dia, id) };
  for (let intento = 0; intento < 2; intento++) {
    const previa = lugar.despuesDeId ? await vecina(tx, ctx, lugar.despuesDeId) : null;
    const siguiente = lugar.antesDeId ? await vecina(tx, ctx, lugar.antesDeId) : null;
    for (const [pedida, v] of [[lugar.despuesDeId, previa], [lugar.antesDeId, siguiente]] as const) {
      if (pedida && (!v || v.archivada || v.dia !== dia)) return { motivo: 'El apunte vecino no existe o no está en ese día.' };
    }
    // Con las dos vecinas desordenadas (alguien movió otro mientras tanto) se hace caso a la de arriba.
    const sigue = previa && siguiente && !(previa.posicion < siguiente.posicion) ? null : siguiente;
    const arriba = previa?.posicion ?? (sigue ? await vecinoMasCercano(tx, ctx, dia, 'antes', sigue.posicion, id) : null);
    const abajo = sigue?.posicion ?? (previa ? await vecinoMasCercano(tx, ctx, dia, 'despues', previa.posicion, id) : null);
    const posicion = posicionEntre(arriba, abajo);
    if (posicion !== null) return { posicion };
    await renumerarDia(tx, ctx, dia);
  }
  throw new Error('No se pudo calcular el lugar del apunte.');
}

// --- Lista ---

export type FiltrosDeApuntes = {
  limite: number;
  cursor?: string | undefined;
  desde?: string | undefined;
  hasta?: string | undefined;
  incluirAtrasados: boolean;
  sinFecha: boolean;
  hechos: 'no' | 'si' | 'todos';
  responsableId?: string | undefined;
  etiqueta?: string | undefined;
  texto?: string | undefined;
  hoy: string;
};

const ULTIMO_DIA = 'infinity';
export const codificarCursor = (dia: string | null, posicion: number, id: string) => Buffer.from(`${dia ?? ULTIMO_DIA}|${posicion}|${id}`).toString('base64url');
const FORMA_DE_CURSOR = /^(\d{4}-\d{2}-\d{2}|infinity)\|(-?[0-9.e+-]+)\|([0-9a-f-]{36})$/;

export function decodificarCursor(cursor: string): { dia: string; posicion: number; id: string } | null {
  const m = FORMA_DE_CURSOR.exec(Buffer.from(cursor, 'base64url').toString('utf8'));
  return m?.[1] && m[2] && m[3] && Number.isFinite(Number(m[2])) ? { dia: m[1], posicion: Number(m[2]), id: m[3] } : null;
}

const SIN_MARCAS = /\p{M}/gu;
/** Parte del título, del detalle o de la etiqueta, sin importar tildes ni mayúsculas. */
function coincideCon(texto: string): SQL {
  const limpio = texto.normalize('NFD').replace(SIN_MARCAS, '').toLowerCase();
  const patron = `%${limpio.replace(/[\\%_]/g, '\\$&')}%`;
  return sql`translate(lower(concat_ws(' ', ${apuntes.titulo}, ${apuntes.detalle}, ${apuntes.etiqueta})), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunaeiouun') like ${patron}`;
}

function filtroDeDias(f: FiltrosDeApuntes): SQL | undefined {
  if (f.sinFecha) return sql`${apuntes.dia} is null`;
  const rango = and(f.desde ? gte(apuntes.dia, f.desde) : undefined, f.hasta ? lte(apuntes.dia, f.hasta) : undefined);
  const hayRango = f.desde !== undefined || f.hasta !== undefined;
  if (!hayRango) return undefined;
  return f.incluirAtrasados ? or(rango, and(sql`${apuntes.dia} < ${f.hoy}::date`, sql`${apuntes.hechoEn} is null`)) : rango;
}

/** Por día (sin fecha al final), luego por su lugar. Con cursor por `(día, posición, id)`. */
export async function listarApuntes(tx: Transaccion, ctx: ContextoDeEmpresa, f: FiltrosDeApuntes): Promise<{ items: Apunte[]; siguiente: string | null } | 'cursor_invalido'> {
  const pos = f.cursor ? decodificarCursor(f.cursor) : null;
  if (f.cursor && !pos) return 'cursor_invalido';
  const claveDeDia = sql`coalesce(${apuntes.dia}, 'infinity'::date)`;
  const filas = (await tx
    .select(columnas)
    .from(apuntes)
    .where(
      and(
        deEmpresa(ctx),
        vivo,
        filtroDeDias(f),
        f.hechos === 'no' ? sql`${apuntes.hechoEn} is null` : f.hechos === 'si' ? sql`${apuntes.hechoEn} is not null` : undefined,
        f.responsableId ? eq(apuntes.responsableId, f.responsableId) : undefined,
        f.etiqueta ? sql`lower(${apuntes.etiqueta}) = lower(${f.etiqueta})` : undefined,
        f.texto ? coincideCon(f.texto) : undefined,
        pos ? sql`(${claveDeDia}, ${apuntes.posicion}, ${apuntes.id}) > (${pos.dia}::date, ${pos.posicion}::float8, ${pos.id}::uuid)` : undefined,
      ),
    )
    .orderBy(claveDeDia, asc(apuntes.posicion), asc(apuntes.id))
    .limit(f.limite + 1)) as Apunte[];
  const pagina = filas.slice(0, f.limite);
  const ultimo = pagina.at(-1);
  return { items: pagina, siguiente: filas.length > f.limite && ultimo ? codificarCursor(ultimo.dia, ultimo.posicion, ultimo.id) : null };
}

// --- Pasar a mañana ---

/**
 * Pasa a `manana` todos los apuntes sin hacer de `hoy` y de días anteriores (los sin fecha no), al final de ese día y en su
 * mismo orden, con un evento `movido` cada uno. Todo en una sola instrucción. Devuelve cuántos pasaron.
 */
export async function pasarAManana(tx: Transaccion, ctx: ContextoDeEmpresa, d: { hoy: string; manana: string; soloMios: boolean }): Promise<number> {
  const r = await tx.execute(sql`
    with tope as (select coalesce(max(posicion), 0) as t from core.apuntes
                   where tenant_id = ${ctx.empresaId} and archivado_en is null and dia = ${d.manana}::date),
         por_mover as (select id, dia as anterior, row_number() over (order by dia, posicion, id) as n from core.apuntes
                        where tenant_id = ${ctx.empresaId} and archivado_en is null and hecho_en is null and dia <= ${d.hoy}::date
                          and (not ${d.soloMios} or responsable_id = ${ctx.usuarioId})),
         movidos as (update core.apuntes a set dia = ${d.manana}::date, posicion = tope.t + p.n * ${PASO_DE_POSICION}
                       from por_mover p, tope
                      where a.tenant_id = ${ctx.empresaId} and a.id = p.id
                  returning a.id, p.anterior)
    insert into core.apunte_eventos (tenant_id, apunte_id, accion, dia_anterior, dia_nuevo, usuario_id)
    select ${ctx.empresaId}, id, 'movido', anterior, ${d.manana}::date, ${ctx.usuarioId} from movidos
    returning apunte_id`);
  return r.rows.length;
}

// --- Historial ---

export type EventoDeApunte = {
  id: string;
  accion: AccionDeApunte;
  diaAnterior: string | null;
  diaNuevo: string | null;
  usuarioId: string;
  usuarioNombre: string | null;
  creadoEn: Date;
};

export async function registrarEvento(tx: Transaccion, ctx: ContextoDeEmpresa, apunteId: string, e: { accion: AccionDeApunte; diaAnterior?: string | null; diaNuevo?: string | null }): Promise<void> {
  await tx.execute(sql`
    insert into core.apunte_eventos (tenant_id, apunte_id, accion, dia_anterior, dia_nuevo, usuario_id)
    values (${ctx.empresaId}, ${apunteId}, ${e.accion}, ${e.diaAnterior ?? null}::date, ${e.diaNuevo ?? null}::date, ${ctx.usuarioId})`);
}

const MAXIMO_DE_HISTORIAL = 200;

/** Lo más reciente primero. */
export async function historialDe(tx: Transaccion, ctx: ContextoDeEmpresa, apunteId: string): Promise<EventoDeApunte[]> {
  const r = await tx.execute<{ id: string; accion: AccionDeApunte; dia_anterior: string | null; dia_nuevo: string | null; usuario_id: string; usuario_nombre: string | null; creado_en: Date }>(sql`
    select e.id, e.accion, e.dia_anterior::text, e.dia_nuevo::text, e.usuario_id, e.creado_en,
           (select m.nombre from core.v_miembros m where m.usuario_id = e.usuario_id) as usuario_nombre
      from core.apunte_eventos e
     where e.tenant_id = ${ctx.empresaId} and e.apunte_id = ${apunteId}
     order by e.creado_en desc, e.id desc limit ${MAXIMO_DE_HISTORIAL}`);
  return r.rows.map((f) => ({ id: f.id, accion: f.accion, diaAnterior: f.dia_anterior, diaNuevo: f.dia_nuevo, usuarioId: f.usuario_id, usuarioNombre: f.usuario_nombre, creadoEn: new Date(f.creado_en) }));
}
