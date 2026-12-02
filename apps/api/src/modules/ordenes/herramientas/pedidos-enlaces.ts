import { exito, rechazo, type EnlaceDePedidoDto, type ErrorDeRespuesta } from '@capaz/shared';
import { hashCanonico } from '../../../core/herramientas/confirmacion.js';
import { definirHerramienta, type ContextoDeHerramienta } from '../../../core/herramientas/tipos.js';
import { estadoDeEnlace, hashDeToken, nuevoToken, vencimientoDe } from '../../../core/publico/enlace.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { codigoDePedido } from '../domain/pedido.js';
import { motivoParaNoCompartir } from '../domain/seguimiento.js';
import { crearEnlaceDePedido, enlacesDePedido, revocarEnlaceDePedido, verEnlaceDePedido, type EnlaceDePedido } from '../repositories/enlaces.repository.js';
import { verPedido, type Pedido } from '../repositories/pedidos.repository.js';
import { ID, MODULO, NO_EXISTE, alcanceDePedidos, estadoDe } from './comunes.js';

// Enlace de seguimiento de un pedido. El token completo solo sale en la respuesta de `pedido_enlace_generar`.

const NO_EXISTE_ENLACE = 'No existe ese enlace.';

export const aEnlaceDePedidoDto = (e: EnlaceDePedido, ahora = new Date()): EnlaceDePedidoDto => ({
  id: e.id,
  pedidoId: e.pedidoId,
  estado: estadoDeEnlace(e, ahora),
  venceEn: e.venceEn.toISOString(),
  revocadoEn: e.revocadoEn?.toISOString() ?? null,
  vistas: e.vistas,
  ultimaVistaEn: e.ultimaVistaEn?.toISOString() ?? null,
  creadoEn: e.creadoEn.toISOString(),
});

type Compartible = { ok: true; p: Pedido; codigo: string } | { ok: false; error: ErrorDeRespuesta };

async function pedidoCompartible(tx: Transaccion, ctx: ContextoDeHerramienta, id: string): Promise<Compartible> {
  const p = await verPedido(tx, ctx, id, { alcance: alcanceDePedidos(ctx) });
  if (!p) return rechazo('no_encontrado', NO_EXISTE);
  const motivo = motivoParaNoCompartir(estadoDe(p));
  if (motivo) return rechazo('conflicto', motivo);
  return { ok: true, p, codigo: codigoDePedido(p.serie, p.anio, p.numero) };
}

function crearGenerar(base: string) {
  return definirHerramienta('pedido_enlace_generar', {
    modulo: MODULO,
    permiso: 'ordenes:editar',
    criticidad: 'critica',
    ayuda: {
      titulo: 'Crear el enlace para que el cliente siga su pedido',
      paraQueSirve: 'Crea un enlace público donde el cliente ve en qué va su pedido, la fecha de entrega y lo que pidió, sin precios y sin entrar al sistema. El enlace completo se muestra una sola vez.',
      cuandoUsarla: 'Cuando el cliente pregunta cómo va su trabajo o quieres avisarle de antemano.',
      campos: [ID, { nombre: 'diasDeVigencia', queSeAnota: 'Cuántos días vale el enlace (1 a 365; por defecto 90).', ejemplo: '30' }],
      ejemploTecleado: 'crear el enlace de seguimiento del pedido de Imprenta Sol',
      ejemploHablado: 'mándale a Imprenta Sol el enlace de su pedido',
      erroresComunes: ['Confirma el pedido antes de compartirlo.', 'El pedido está cancelado.'],
      relacionadas: ['pedido_enlaces_listar', 'pedido_enlace_revocar', 'pedido_ver'],
    },
    // Solo cifras y códigos: nunca el token ni nombres (R13).
    auditar: (a, datos) => ({ entidadTipo: 'enlace', entidadId: datos?.enlace.id, resumen: { codigo: datos?.codigo ?? null, diasDeVigencia: a.diasDeVigencia } }),
    async resumir(args, ctx, tx) {
      const r = await pedidoCompartible(tx, ctx, args.id);
      if (!r.ok) return r;
      return {
        ok: true,
        resumen: {
          resumen: `¿Creo un enlace para que el cliente siga el pedido ${r.codigo}? Quien lo tenga verá en qué va, la fecha de entrega y lo que pidió (sin precios) durante ${args.diasDeVigencia} días.`,
          huella: hashCanonico({ pedidoId: r.p.id, version: r.p.version, dias: args.diasDeVigencia }),
        },
      };
    },
    async ejecutar(args, ctx, tx) {
      const r = await pedidoCompartible(tx, ctx, args.id);
      if (!r.ok) return r;
      const token = nuevoToken();
      const fila = await crearEnlaceDePedido(tx, ctx, { pedidoId: r.p.id, tokenHash: hashDeToken(token), venceEn: vencimientoDe(new Date(), args.diasDeVigencia) });
      return exito({ enlace: aEnlaceDePedidoDto(fila), url: `${base}/api/v1/p/${token}`, codigo: r.codigo });
    },
  });
}

const pedidoEnlacesListar = definirHerramienta('pedido_enlaces_listar', {
  modulo: MODULO,
  permiso: 'ordenes:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Ver los enlaces de seguimiento de un pedido',
    paraQueSirve: 'Lista los enlaces que se crearon para el cliente: hasta cuándo valen, cuántas veces se abrieron y si están desactivados. No muestra el enlace en sí.',
    cuandoUsarla: 'Para saber si el cliente ya lo abrió o para desactivar uno.',
    campos: [{ nombre: 'pedidoId', queSeAnota: 'Identificador del pedido.', ejemplo: '0192f0c4-7b1e-7000-8000-000000000010' }],
    ejemploTecleado: 'enlaces del pedido de Imprenta Sol',
    ejemploHablado: '¿ya abrió Imprenta Sol el enlace de su pedido?',
    erroresComunes: ['No existe ese pedido.'],
    relacionadas: ['pedido_enlace_generar', 'pedido_enlace_revocar'],
  },
  async ejecutar(args, ctx, tx) {
    const p = await verPedido(tx, ctx, args.pedidoId, { alcance: alcanceDePedidos(ctx) });
    if (!p) return rechazo('no_encontrado', NO_EXISTE);
    const ahora = new Date();
    return exito({ items: (await enlacesDePedido(tx, ctx, p.id)).map((e) => aEnlaceDePedidoDto(e, ahora)) });
  },
});

const pedidoEnlaceRevocar = definirHerramienta('pedido_enlace_revocar', {
  modulo: MODULO,
  permiso: 'ordenes:editar',
  criticidad: 'normal',
  idempotente: true,
  ayuda: {
    titulo: 'Desactivar el enlace de seguimiento de un pedido',
    paraQueSirve: 'Hace que el enlace deje de funcionar: quien lo abra verá que ya no está disponible. Si ya estaba desactivado, no cambia nada.',
    cuandoUsarla: 'Cuando mandaste el enlace a la persona equivocada.',
    campos: [{ nombre: 'id', queSeAnota: 'Identificador del enlace (sale en la lista de enlaces).', ejemplo: '0192f0c4-7b1e-7000-8000-000000000031' }],
    ejemploTecleado: 'desactivar el enlace del pedido de Imprenta Sol',
    ejemploHablado: 'quita el enlace que le mandé a Imprenta Sol',
    erroresComunes: ['No existe ese enlace.'],
    relacionadas: ['pedido_enlaces_listar', 'pedido_enlace_generar'],
  },
  auditar: (_a, datos) => ({ entidadTipo: 'enlace', entidadId: datos?.id }),
  async ejecutar(args, ctx, tx) {
    const previo = await verEnlaceDePedido(tx, ctx, args.id);
    // El alcance «propios» vale también aquí: un enlace de un pedido ajeno «no existe».
    const p = previo && (await verPedido(tx, ctx, previo.pedidoId, { alcance: alcanceDePedidos(ctx) }));
    if (!previo || !p) return rechazo('no_encontrado', NO_EXISTE_ENLACE);
    return exito(aEnlaceDePedidoDto((await revocarEnlaceDePedido(tx, ctx, previo.id)) ?? previo));
  },
});

export function crearHerramientasDeEnlacesDePedido(d: { urlBase: string }) {
  return [crearGenerar(d.urlBase.replace(/\/+$/, '')), pedidoEnlacesListar, pedidoEnlaceRevocar];
}
