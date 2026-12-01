import { AsyncLocalStorage } from 'node:async_hooks';
import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

// La ÚNICA puerta a la base para el código de negocio (regla 2; portado de Cotizín). Abre una
// transacción con el grupo de conexiones de la aplicación (`capaz_app`), fija `app.tenant_id` y
// `app.user_id` con `set_config(..., true)` (locales a la transacción: el pooling no los filtra)
// y corre `fn`. De ahí para abajo la RLS aísla aunque un `where` se olvide.

export type BaseDeDatos = NodePgDatabase<Record<string, never>>;
export type Transaccion = Parameters<Parameters<BaseDeDatos['transaction']>[0]>[0];

export type ContextoDeEmpresa = { empresaId: string; usuarioId: string };

/** Lo comparten la transacción y sus puntos de guardado. */
type Estado = { huboEventos: boolean };
type Activa = { empresaId: string; tx: Transaccion; estado: Estado };

/** Qué hacer cuando una transacción que dejó eventos ya se confirmó. */
export type AlConfirmarEventos = (empresaId: string) => Promise<void>;
const transaccionActual = new AsyncLocalStorage<Activa>();

export class CambioDeEmpresa extends Error {
  constructor() {
    super('No se puede cambiar de empresa dentro de una transacción activa.');
    this.name = 'CambioDeEmpresa';
  }
}

export function crearConEmpresa(db: BaseDeDatos, alConfirmarEventos: () => AlConfirmarEventos | undefined = () => undefined) {
  return async function conEmpresa<T>(ctx: ContextoDeEmpresa, fn: (tx: Transaccion) => Promise<T>): Promise<T> {
    if (!ctx.empresaId) throw new Error('conEmpresa exige una empresa.');
    const actual = transaccionActual.getStore();
    if (actual) {
      if (actual.empresaId !== ctx.empresaId) throw new CambioDeEmpresa();
      return fn(actual.tx);
    }
    const estado: Estado = { huboEventos: false };
    const resultado = await db.transaction(async (tx) => {
      await tx.execute(
        sql`select set_config('app.tenant_id', ${ctx.empresaId}, true), set_config('app.user_id', ${ctx.usuarioId}, true)`,
      );
      return transaccionActual.run({ empresaId: ctx.empresaId, tx, estado }, () => fn(tx));
    });
    // Ya confirmada: si la transacción se revierte no se llega aquí.
    if (estado.huboEventos) await alConfirmarEventos()?.(ctx.empresaId);
    return resultado;
  };
}

export type ConEmpresa = ReturnType<typeof crearConEmpresa>;

/** La transacción en curso, si el llamador está dentro de `conEmpresa`. */
export const transaccionEnCurso = (): Transaccion | undefined => transaccionActual.getStore()?.tx;

/** Lo llama `emitir`: la transacción en curso dejó algo que repartir. */
export function anotarEventoEmitido(): void {
  const actual = transaccionActual.getStore();
  if (actual) actual.estado.huboEventos = true;
}

/**
 * Abre un punto de guardado (transacción anidada) y lo registra como la transacción en curso, para que
 * `emitir()` y `siguienteNumero()` —que exigen la transacción en curso— funcionen dentro de él.
 * Solo se usa dentro de `conEmpresa`.
 */
export async function conPuntoDeGuardado<T>(tx: Transaccion, fn: (punto: Transaccion) => Promise<T>): Promise<T> {
  const actual = transaccionActual.getStore();
  if (!actual) throw new Error('conPuntoDeGuardado solo se usa dentro de conEmpresa.');
  return tx.transaction((punto) => transaccionActual.run({ ...actual, tx: punto }, () => fn(punto)));
}
