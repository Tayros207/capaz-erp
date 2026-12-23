import { Injectable } from '@nestjs/common';
import type { PedidoDelPeriodo } from '@capaz/shared';
import type { ContextoDeEmpresa, Transaccion } from '../../infra/database/con-empresa.js';
import type { ContextoDeHerramienta } from '../herramientas/tipos.js';
import { accesoALaFuente } from '../modulos/acceso-a-fuente.js';

// Las ventas (pedidos confirmados) de un periodo. Finanzas las necesita para saber si falta facturar alguna y no importa a ese
// módulo: Pedidos declara aquí cómo leerlas al arrancar (`onModuleInit`).

export type FuenteDePedidos = {
  modulo: string;
  permiso: string;
  /** Los confirmados con fecha dentro del rango (los dos días incluidos); ni borradores ni cancelados. */
  leer(tx: Transaccion, ctx: ContextoDeEmpresa, rango: { desde: string; hasta: string }): Promise<PedidoDelPeriodo[]>;
};

@Injectable()
export class RegistroDePedidosDelPeriodo {
  private fuente: FuenteDePedidos | null = null;

  agregar(fuente: FuenteDePedidos): void {
    if (this.fuente) throw new Error(`Ya hay una fuente de pedidos: «${this.fuente.modulo}».`);
    this.fuente = fuente;
  }

  /** `null` si no los puede ver todos: así nadie concluye que no falta ninguno. `sinModulo`: la empresa no usa Pedidos. */
  async leer(tx: Transaccion, ctx: ContextoDeHerramienta, rango: { desde: string; hasta: string }): Promise<{ pedidos: PedidoDelPeriodo[] | null; sinModulo: boolean }> {
    const lectura = accesoALaFuente(ctx, this.fuente, true);
    return { pedidos: lectura === 'incluidas' && this.fuente ? await this.fuente.leer(tx, ctx, rango) : null, sinModulo: lectura === 'sin_modulo' };
  }
}
