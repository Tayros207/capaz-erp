import type { Tool } from '@modelcontextprotocol/client';
import { exito, rechazo, type ResultadoMcp } from '@capaz/shared';
import { hashCanonico } from '../../../core/herramientas/confirmacion.js';
import { definirHerramienta, type ContextoDeHerramienta, type HerramientaRegistrada } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { AYUDAS_MCP } from '../ayudas.js';
import { ValidadorAcotado, validarArgumentos } from '../cliente/validador.js';
import { direccionParaMostrar } from '../domain/catalogo.js';
import { MAX_CARACTERES_A_REVISAR, MAX_LLAMADAS_POR_TURNO } from '../domain/limites.js';
import { datosALaVista, lineaALaVista } from '../domain/texto-revisable.js';
import { entradaDeCatalogo } from '../domain/veredicto-de-fila.js';
import { conCuenta } from '../conectado.js';
import { comoRechazo, conLugar, falloDeEscritura } from '../fallos.js';
import { comoResultado, prepararLlamada, type Pedido, type Preparada } from '../llamada.js';
import { administraMcp, puerta, type Rechazo } from '../puerta.js';
import { limitarEsperaDeCandados } from '../repositories/comun.js';
import * as cuentas from '../repositories/cuentas.js';
import type { ServicioMcp } from '../servicio.js';

// Consultar (lecturas revisadas) y ejecutar (escrituras, siempre aprobadas por una persona en pantalla). La llamada
// externa ocurre dentro de la transacción de la herramienta, que hasta entonces no tocó la fila de la cuenta.

const auditarPedido = (a: Pedido, datos: ResultadoMcp | null) => ({ entidadTipo: 'mcp_operacion', entidadId: a.servidorId, resumen: { operacion: a.operacion, esError: datos?.esError ?? null } });

const llamarServidor = (s: ServicioMcp, ctx: ContextoDeHerramienta, tx: Transaccion, p: Preparada, args: Pedido, alEnviar: () => void) =>
  conCuenta(s, ctx, tx, { servidor: p.servidor, cuentaId: p.cuenta.id }, (c) => {
    alEnviar();
    // La definición FIJADA (ya comprobada contra su huella), no la que el servidor publique ahora.
    return c.llamar(p.definicion as unknown as Tool, args.argumentos);
  });

async function consultarAhora(s: ServicioMcp, ctx: ContextoDeHerramienta, tx: Transaccion, args: Pedido) {
  const preparada = await prepararLlamada(s, ctx, tx, args, 'lectura');
  if (!preparada.ok) return preparada;
  const p = preparada.lista;
  try {
    // El uso se anota DENTRO del lugar: toda segunda conexión de la base mientras se retiene la de la herramienta va con cupo
    // (si no, una ráfaga deja el grupo de conexiones esperándose a sí mismo).
    const r = await conLugar(s, ctx, async () => {
      const resultado = await llamarServidor(s, ctx, tx, p, args, () => undefined);
      await s.enOtraTransaccion(ctx, (otra) => cuentas.registrarUso(otra, ctx, p.cuenta.id)).catch(() => undefined);
      return { ok: true as const, resultado };
    });
    if (!r.ok) return r;
    return exito(comoResultado(p, args.operacion, r.resultado));
  } catch (error) {
    return comoRechazo(error);
  }
}

const consultar = (s: ServicioMcp) =>
  definirHerramienta('mcp_consultar', {
    modulo: 'mcp',
    permiso: 'mcp:usar',
    criticidad: 'lectura',
    contenidoExterno: true,
    maximoPorTurno: MAX_LLAMADAS_POR_TURNO,
    ayuda: AYUDAS_MCP.consultar,
    auditar: auditarPedido,
    async ejecutar(args, ctx, tx) {
      return (await puerta(s, ctx, tx, { sale: true })) ?? consultarAhora(s, ctx, tx, args);
    },
  });

/** Todo lo que se comprueba antes de pedir la aprobación Y otra vez antes de enviar. */
async function prepararEscritura(s: ServicioMcp, ctx: ContextoDeHerramienta, tx: Transaccion, args: Pedido): Promise<{ ok: true; lista: Preparada } | Rechazo> {
  const no = await puerta(s, ctx, tx, { pantalla: 'confirmacion', sale: true });
  if (no) return no;
  const preparada = await prepararLlamada(s, ctx, tx, args, 'activa');
  if (!preparada.ok) return preparada;
  const validos = validarArgumentos(new ValidadorAcotado(), preparada.lista.definicion.inputSchema, args.argumentos);
  if (!validos.ok) return rechazo('argumentos_invalidos', validos.error) as Rechazo;
  if (datosALaVista(args.argumentos).length > MAX_CARACTERES_A_REVISAR) return rechazo('argumentos_invalidos', 'Es demasiado texto para que una persona lo revise antes de aprobarlo: divídelo en partes.') as Rechazo;
  return preparada;
}

function resumenDeEscritura(ctx: ContextoDeHerramienta, p: Preparada, args: Pedido): string {
  const { fila, resuelto } = p.servidor;
  const nuestra = entradaDeCatalogo(resuelto.catalogo, args.operacion)?.resumen;
  return [
    'Vas a hacer un cambio en un servicio externo con TU cuenta conectada. Capaz no lo puede deshacer.',
    `Servidor: «${lineaALaVista(fila.nombre)}» (${lineaALaVista(direccionParaMostrar(resuelto.url, administraMcp(ctx)))})`,
    `Operación: ${args.operacion}${nuestra ? ` · ${nuestra}` : ''}`,
    'Esto es exactamente lo que se enviará:',
    datosALaVista(args.argumentos),
  ].join('\n');
}

/** El estado sobre el que se confirma: destino, definición, datos exactos, cuenta y cuántos envíos lleva. */
const huellaDeEscritura = (p: Preparada, args: Pedido): string =>
  hashCanonico({
    servidor: p.servidor.fila.id,
    url: p.servidor.resuelto.url.href,
    hashEsquema: p.hashEsquema,
    operacion: args.operacion,
    argumentos: args.argumentos,
    cuenta: p.cuenta.id,
    emisor: p.cuenta.emisor,
    enviadas: p.cuenta.escriturasEnviadas,
  });

/**
 * Anota el envío en su propia transacción (confirmada antes de salir) y envía. Si algo falla después, la confirmación
 * ya quedó gastada: la huella cambió y hay que volver a revisar.
 */
async function enviar(s: ServicioMcp, ctx: ContextoDeHerramienta, tx: Transaccion, p: Preparada, args: Pedido, enviadasAlConfirmar: number) {
  let enviada = false;
  try {
    const r = await conLugar(s, ctx, async () => {
      const reservada = await s.enOtraTransaccion(ctx, async (otra) => {
        await limitarEsperaDeCandados(otra);
        return cuentas.reservarEscritura(otra, ctx, p.cuenta.id, enviadasAlConfirmar);
      });
      if (!reservada) return rechazo('conflicto', 'Mientras confirmabas se envió otro cambio con esta cuenta. Vuelve a revisarlo y confirma.') as Rechazo;
      return { ok: true as const, resultado: await llamarServidor(s, ctx, tx, p, args, () => (enviada = true)) };
    });
    return r.ok ? exito(comoResultado(p, args.operacion, r.resultado)) : r;
  } catch (error) {
    return falloDeEscritura(error, enviada);
  }
}

/** Lo que responde el ejecutor si algo inesperado falla: la petición pudo haber salido y lo de fuera no se revierte. */
export const SI_FALLA_TRAS_APROBAR =
  'Ocurrió un error inesperado. Si ya lo habías aprobado, no se sabe si el cambio llegó a hacerse: revísalo en el servicio antes de volver a aprobarlo.';
const CAMBIO_A_MITAD = 'Algo cambió mientras confirmabas (la cuenta, el servidor o la operación): no se envió nada. Vuelve a revisarlo y confirma.';

const ejecutar = (s: ServicioMcp) => {
  /** Lo confirmado en esta misma transacción: los envíos que llevaba la cuenta y la huella de lo que se iba a enviar. */
  const confirmadas = new WeakMap<Transaccion, { enviadas: number; huella: string }>();
  return definirHerramienta('mcp_ejecutar', {
    modulo: 'mcp',
    permiso: 'mcp:usar',
    criticidad: 'critica',
    contenidoExterno: true,
    siFallaInesperadamente: SI_FALLA_TRAS_APROBAR,
    ayuda: AYUDAS_MCP.ejecutar,
    auditar: auditarPedido,
    async resumir(args, ctx, tx) {
      const r = await prepararEscritura(s, ctx, tx, args);
      if (!r.ok) return r;
      const huella = huellaDeEscritura(r.lista, args);
      confirmadas.set(tx, { enviadas: r.lista.cuenta.escriturasEnviadas, huella });
      return { ok: true, resumen: { resumen: resumenDeEscritura(ctx, r.lista, args), huella } };
    },
    async ejecutar(args, ctx, tx) {
      // Justo antes de salir se comprueba todo otra vez (interruptores, servidor, cuenta y operación)…
      const r = await prepararEscritura(s, ctx, tx, args);
      if (!r.ok) return r;
      const confirmada = confirmadas.get(tx);
      if (confirmada === undefined) return rechazo('confirmacion_solo_ui', 'Este cambio necesita la aprobación de una persona en pantalla.');
      // …y solo sale si lo que se va a enviar es EXACTAMENTE lo confirmado (misma huella con lo leído ahora).
      if (huellaDeEscritura(r.lista, args) !== confirmada.huella) return rechazo('confirmacion_desactualizada', CAMBIO_A_MITAD);
      return enviar(s, ctx, tx, r.lista, args, confirmada.enviadas);
    },
  });
};

export const herramientasDeLlamadas = (s: ServicioMcp): HerramientaRegistrada[] => [consultar(s), ejecutar(s)];
