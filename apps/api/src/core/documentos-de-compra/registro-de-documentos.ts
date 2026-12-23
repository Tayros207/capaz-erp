import { Injectable } from '@nestjs/common';
import type { DocumentoDeCompras, LecturaDeCompras } from '@capaz/shared';
import type { ContextoDeEmpresa, Transaccion } from '../../infra/database/con-empresa.js';
import type { ContextoDeHerramienta } from '../herramientas/tipos.js';
import { accesoALaFuente } from '../modulos/acceso-a-fuente.js';

// Las facturas y boletas que se registran en Compras. Finanzas las necesita para armar el registro del mes y no importa a ese módulo:
// Compras declara aquí cómo leerlas al arrancar (`onModuleInit`), igual que los trabajos de una constancia.

export type FuenteDeDocumentosDeCompra = {
  modulo: string;
  /** El permiso con que ese módulo deja ver sus documentos: quien no lo tiene no los recibe por otra puerta. */
  permiso: string;
  /** Los que tienen fecha dentro del rango (los dos días incluidos), con los anulados marcados. */
  leer(tx: Transaccion, ctx: ContextoDeEmpresa, rango: { desde: string; hasta: string }): Promise<DocumentoDeCompras[]>;
};

@Injectable()
export class RegistroDeDocumentosDeCompra {
  private fuente: FuenteDeDocumentosDeCompra | null = null;

  agregar(fuente: FuenteDeDocumentosDeCompra): void {
    if (this.fuente) throw new Error(`Ya hay una fuente de documentos de compra: «${this.fuente.modulo}».`);
    this.fuente = fuente;
  }

  /** Con el acceso de quien pregunta. Si no los puede ver, lo dice en vez de callar un total que se queda corto. */
  async leer(tx: Transaccion, ctx: ContextoDeHerramienta, rango: { desde: string; hasta: string }): Promise<{ lectura: LecturaDeCompras; documentos: DocumentoDeCompras[] }> {
    const lectura = accesoALaFuente(ctx, this.fuente);
    if (lectura !== 'incluidas' || !this.fuente) return { lectura, documentos: [] };
    return { lectura, documentos: await this.fuente.leer(tx, ctx, rango) };
  }
}
