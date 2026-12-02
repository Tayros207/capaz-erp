import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { estadoDeEnlace, hashDeToken, pareceToken } from '../../../core/publico/enlace.js';
import { DatabaseService } from '../../../infra/database/database.service.js';
import { armarSeguimiento, type DetalleDeSeguimiento } from '../domain/seguimiento.js';
import { contarVistaDePedido, empresaParaSeguimiento, enlaceDePedidoPorHash } from '../repositories/enlaces.repository.js';
import { lineasDe, verPedido } from '../repositories/pedidos.repository.js';

// Igual que el enlace de una cotización: el grupo de sistema SOLO resuelve de qué empresa es el token; leer el pedido y contar
// la vista ocurre dentro de `conEmpresa` con el rol de la aplicación. Lo que no sirve devuelve `null`, sin decir por qué.

type Fila = { tenant_id: string; vence_en: Date; revocado_en: Date | null };

@Injectable()
export class SeguimientoPublico {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  async ver(token: string): Promise<DetalleDeSeguimiento | null> {
    if (!pareceToken(token)) return null;
    const hash = hashDeToken(token);
    const { rows } = await this.db.sistema.query<Fila>('select tenant_id, vence_en, revocado_en from ordenes.enlaces where token_hash = $1', [hash]);
    const f = rows[0];
    if (!f || estadoDeEnlace({ venceEn: f.vence_en, revocadoEn: f.revocado_en }, new Date()) !== 'vigente') return null;
    const ctx = { empresaId: f.tenant_id, usuarioId: 'enlace' };
    return this.db.conEmpresa(ctx, async (tx) => {
      const enlace = await enlaceDePedidoPorHash(tx, ctx, hash);
      if (!enlace || estadoDeEnlace(enlace, new Date()) !== 'vigente') return null;
      // Pedidos dado de baja o cuenta pausada: no se publica nada (y no se podría ni contar la vista).
      const { rows: servicio } = await tx.execute<{ activo: boolean }>(sql`select core.modulo_activo(${ctx.empresaId}, 'ordenes') as activo`);
      if (!servicio[0]?.activo) return null;
      const pedido = await verPedido(tx, ctx, enlace.pedidoId, { alcance: 'todos' });
      if (!pedido) return null;
      const detalle = armarSeguimiento({ empresa: await empresaParaSeguimiento(tx, ctx), nombre: await this.nombreDe(ctx.empresaId), pedido, lineas: await lineasDe(tx, ctx, pedido.id) });
      if (detalle) await contarVistaDePedido(tx, ctx, enlace.id);
      return detalle;
    });
  }

  /** El nombre de la organización, por si la empresa todavía no cargó su razón social: el cliente tiene que saber de quién es. */
  private async nombreDe(empresaId: string): Promise<string | null> {
    const { rows } = await this.db.auth.query<{ name: string }>('select name from auth.organization where id = $1', [empresaId]);
    return rows[0]?.name ?? null;
  }
}
