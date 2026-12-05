import { exito, rechazo, type CuentaMcp } from '@capaz/shared';
import { definirHerramienta, type ContextoDeHerramienta, type HerramientaRegistrada } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { consumirPendiente, guardarPendiente } from '../almacenes/autorizaciones.js';
import { cifrarCredenciales } from '../almacenes/credenciales.js';
import { almacenDeRegistros } from '../almacenes/registros.js';
import { AYUDAS_MCP } from '../ayudas.js';
import { ErrorMcp, MENSAJES_MCP } from '../cliente/errores.js';
import { completarAutorizacion, prepararAutorizacion, type CredencialesMcp, type RetornoDeAutorizacion } from '../cliente/oauth.js';
import { MAX_CONEXIONES_POR_VENTANA, VENTANA_DE_INTENTOS_MS } from '../domain/limites.js';
import { comoRechazo, conLugar } from '../fallos.js';
import { comoCuenta } from '../mapeo.js';
import { puerta, type Rechazo } from '../puerta.js';
import * as autorizaciones from '../repositories/autorizaciones.js';
import { limitarEsperaDeCandados } from '../repositories/comun.js';
import * as cuentas from '../repositories/cuentas.js';
import type { ServicioMcp } from '../servicio.js';
import { buscarListo, type ServidorListo } from '../servidor-listo.js';

// La cuenta de UNA persona: conectar (OAuth), completar y quitar. Conectar y completar solo corren desde la pantalla:
// por el asistente, su huella guardaría el `state` y el código.

const demasiados = () => rechazo('demasiados_intentos', 'Demasiados intentos de conexión. Espera unos minutos.') as Rechazo;

/**
 * El emisor y el alcance los escribió el servidor externo (texto de fuera). La pantalla los muestra; al asistente no le
 * llegan: así esta lista no trae nada de fuera (solo ids, el nombre que puso la empresa, estados, fechas y códigos fijos) y
 * no frena la conversación ni le cierra las lecturas a los servidores conectados.
 */
const sinTextoDeFuera = (c: CuentaMcp): CuentaMcp => ({ ...c, emisor: null, alcance: null });

const listar = (s: ServicioMcp) =>
  definirHerramienta('mcp_cuentas_listar', {
    modulo: 'mcp',
    permiso: 'mcp:usar',
    criticidad: 'lectura',
    ayuda: AYUDAS_MCP.cuentasListar,
    async ejecutar(_args, ctx, tx) {
      const no = await puerta(s, ctx, tx, {});
      if (no) return no;
      const items = (await cuentas.listarMias(tx, ctx)).map((c) => comoCuenta(c.cuenta, c.servidorNombre));
      return exito({ items: ctx.canal === 'ui' ? items : items.map(sinTextoDeFuera) });
    },
  });

/** La parte que sale a la red: descubrir el inicio de sesión, registrarse si hace falta y armar la dirección. */
async function preparar(s: ServicioMcp, ctx: ContextoDeHerramienta, tx: Transaccion, srv: ServidorListo) {
  const { resuelto, fila } = srv;
  return conLugar(s, ctx, async () => {
    const r = await prepararAutorizacion({
      servidor: { url: resuelto.url, hostsPermitidos: resuelto.hostsPermitidos, catalogo: resuelto.catalogo, emisorFijado: fila.emisor },
      config: s.configDeCliente(),
      registros: almacenDeRegistros(s, ctx, fila.id, tx),
      red: { permitirLocales: s.permitirLocales },
      tiempoMs: s.tiempoMs,
    });
    return { ok: true as const, ...r };
  });
}

async function abrirConexion(s: ServicioMcp, ctx: ContextoDeHerramienta, tx: Transaccion, servidorId: string) {
  if (!s.conexiones.intentar(`${ctx.empresaId}:${ctx.usuarioId}`)) return demasiados();
  const encontrado = await buscarListo(s, tx, servidorId, { activo: true });
  if (!encontrado.ok) return encontrado;
  // El mismo tope, contado en la base: vale aunque haya varios procesos.
  if ((await autorizaciones.contarRecientes(tx, ctx, VENTANA_DE_INTENTOS_MS)) >= MAX_CONEXIONES_POR_VENTANA) return demasiados();
  await autorizaciones.purgarViejas(tx, ctx);
  const r = await preparar(s, ctx, tx, encontrado.servidor).catch(comoRechazo);
  if (!r.ok) return r;
  // La fila de la cuenta se toca recién ahora, después de salir a la red.
  await limitarEsperaDeCandados(tx);
  const cuenta = await cuentas.asegurarCuenta(tx, ctx, servidorId);
  await guardarPendiente(s, ctx, tx, cuenta.id, r.pendiente);
  return exito({ urlDeAutorizacion: r.urlDeAutorizacion, emisor: r.emisor, expiraEn: new Date(r.pendiente.expiraEn).toISOString() });
}

const conectar = (s: ServicioMcp) =>
  definirHerramienta('mcp_cuenta_conectar', {
    modulo: 'mcp',
    permiso: 'mcp:usar',
    criticidad: 'normal',
    contenidoExterno: true,
    ayuda: AYUDAS_MCP.cuentaConectar,
    // Nunca la dirección de autorización: lleva el `state`.
    auditar: (a) => ({ entidadTipo: 'mcp_servidor', entidadId: a.servidorId, resumen: { consentimiento: a.consentimiento } }),
    async ejecutar(args, ctx, tx) {
      return (await puerta(s, ctx, tx, { pantalla: true, sale: true })) ?? abrirConexion(s, ctx, tx, args.servidorId);
    },
  });

const invalida = () => rechazo('conflicto', MENSAJES_MCP.estado_invalido) as Rechazo;

type Canjeada = { ok: true; cuenta: cuentas.FilaDeCuenta; servidor: ServidorListo; credenciales: CredencialesMcp };

/**
 * Consume el `state` (en su propia conexión) y canjea el código con los hosts del servidor de HOY, comprobando que el
 * emisor sea el que le corresponde. Quien llama lo corre dentro de UN lugar de llamada externa.
 */
async function canjear(s: ServicioMcp, ctx: ContextoDeHerramienta, tx: Transaccion, retorno: RetornoDeAutorizacion & { state: string }): Promise<Canjeada | Rechazo> {
  const consumida = await consumirPendiente(s, ctx, retorno.state);
  if (!consumida) return invalida();
  const cuenta = await cuentas.buscarMia(tx, ctx, consumida.cuentaId);
  if (!cuenta) return invalida();
  const encontrado = await buscarListo(s, tx, cuenta.servidorId, { activo: true });
  if (!encontrado.ok) return encontrado;
  const srv = encontrado.servidor;
  if (consumida.pendiente.servidorUrl !== srv.resuelto.url.href) return invalida();
  const credenciales = await completarAutorizacion({ pendiente: consumida.pendiente, retorno, red: s.red(srv.resuelto.hostsPermitidos), tiempoMs: s.tiempoMs });
  if (srv.emisor !== null && credenciales.metadatos.emisor !== srv.emisor) throw new ErrorMcp('emisor_no_coincide');
  return { ok: true, cuenta, servidor: srv, credenciales };
}

async function terminarConexion(s: ServicioMcp, ctx: ContextoDeHerramienta, tx: Transaccion, retorno: RetornoDeAutorizacion & { state: string }) {
  // Consumir el `state` pide OTRA conexión de la base mientras la de la herramienta sigue tomada: va dentro del lugar, con
  // tope por persona, empresa y proceso. Fuera de él, una ráfaga de vueltas (aun con `state` falso) colgaba el grupo entero.
  const r = await conLugar(s, ctx, () => canjear(s, ctx, tx, retorno)).catch(comoRechazo);
  if (!r.ok) return r;
  await limitarEsperaDeCandados(tx);
  const guardada = await cuentas.guardarConexion(tx, ctx, r.cuenta.id, { ...cifrarCredenciales(s, ctx, r.cuenta.id, r.credenciales), emisor: r.credenciales.metadatos.emisor });
  return guardada ? exito<CuentaMcp>(comoCuenta(guardada, r.servidor.fila.nombre)) : invalida();
}

const completar = (s: ServicioMcp) =>
  definirHerramienta('mcp_cuenta_completar', {
    modulo: 'mcp',
    permiso: 'mcp:usar',
    criticidad: 'normal',
    contenidoExterno: true,
    ayuda: AYUDAS_MCP.cuentaCompletar,
    auditar: (_a, datos) => ({ entidadTipo: 'mcp_cuenta', entidadId: datos?.id }),
    async ejecutar(args, ctx, tx) {
      return (await puerta(s, ctx, tx, { pantalla: true, sale: true })) ?? terminarConexion(s, ctx, tx, args.retorno);
    },
  });

/**
 * Quitar la propia cuenta se puede SIEMPRE: por eso es del núcleo y sin permiso, aunque la empresa ya no tenga el
 * módulo vigente o haya apagado el interruptor. Solo toca lo de quien llama.
 */
const quitar = (s: ServicioMcp) =>
  definirHerramienta('mcp_cuenta_quitar', {
    modulo: 'core',
    permiso: null,
    criticidad: 'normal',
    ayuda: AYUDAS_MCP.cuentaQuitar,
    auditar: (a) => ({ entidadTipo: 'mcp_servidor', entidadId: a.servidorId }),
    async ejecutar(args, ctx, tx) {
      const no = await puerta(s, ctx, tx, { pantalla: true });
      if (no) return no;
      const cuenta = await cuentas.miaEnServidor(tx, ctx, args.servidorId);
      if (!cuenta) return rechazo('no_encontrado', 'No tienes una cuenta en ese servidor.');
      await limitarEsperaDeCandados(tx);
      await autorizaciones.borrarDeCuenta(tx, ctx, cuenta.id);
      await cuentas.borrarCuenta(tx, ctx, cuenta.id);
      return exito({ quitada: true as const });
    },
  });

export const herramientasDeCuentas = (s: ServicioMcp): HerramientaRegistrada[] => [listar(s), conectar(s), completar(s), quitar(s)];
