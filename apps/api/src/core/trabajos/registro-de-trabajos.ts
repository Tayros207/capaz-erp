import { Injectable } from '@nestjs/common';
import type { TrabajoDeConstanciaDto } from '@capaz/shared';
import type { ContextoDeEmpresa, Transaccion } from '../../infra/database/con-empresa.js';

// El trabajo que originó una cuenta. Cada módulo sabe leer el suyo y Finanzas pregunta sin importar a ninguno.

/** De quién es y qué se hizo, tal como está guardado en su módulo. */
export type Trabajo = { clienteId: string; detalle: TrabajoDeConstanciaDto };

export type LectorDeTrabajo = {
  /** El `origenTipo` de las deudas que este lector entiende (`pedido`, `produccion`). */
  origenTipo: string;
  /** `null` si no existe o ya no cuenta (cancelado, anulado). */
  leer(tx: Transaccion, ctx: ContextoDeEmpresa, origenId: string): Promise<Trabajo | null>;
};

const IDENTIFICADOR = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Quién sabe leer cada trabajo. Cada módulo agrega el suyo al arrancar (`onModuleInit`). */
@Injectable()
export class RegistroDeTrabajos {
  private readonly lectores = new Map<string, LectorDeTrabajo>();

  agregar(lector: LectorDeTrabajo): void {
    if (this.lectores.has(lector.origenTipo)) throw new Error(`Ya existe un lector de trabajos para el origen «${lector.origenTipo}».`);
    this.lectores.set(lector.origenTipo, lector);
  }

  /** El origen de una deuda es texto libre: lo que no sea un identificador no llega a la base. */
  async leer(tx: Transaccion, ctx: ContextoDeEmpresa, origenTipo: string, origenId: string): Promise<Trabajo | null> {
    if (!IDENTIFICADOR.test(origenId)) return null;
    return (await this.lectores.get(origenTipo)?.leer(tx, ctx, origenId)) ?? null;
  }
}
