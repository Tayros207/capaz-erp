import { exito, rechazo, type ServidorMcp } from '@capaz/shared';
import { hashCanonico } from '../../../core/herramientas/confirmacion.js';
import { definirHerramienta, type ContextoDeHerramienta, type HerramientaRegistrada } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { AYUDAS_MCP } from '../ayudas.js';
import { descubrirEmisor } from '../cliente/oauth.js';
import { CATALOGO, servidorDeCatalogo, validarUrlDeServidor } from '../domain/catalogo.js';
import { MAX_SERVIDORES_A_MEDIDA } from '../domain/limites.js';
import { lineaALaVista } from '../domain/texto-revisable.js';
import { comoRechazo, conLugar } from '../fallos.js';
import { comoServidor, sinActivar } from '../mapeo.js';
import { administraMcp, puerta, type Rechazo } from '../puerta.js';
import { listarMias, miaEnServidor } from '../repositories/cuentas.js';
import * as repo from '../repositories/servidores.js';
import type { ServicioMcp } from '../servicio.js';
import { noExisteServidor } from '../servidor-listo.js';

// Servidores de la empresa: del catálogo (revisados, en el código) o a medida por su dirección. Administrarlos es de
// una persona propietaria o administradora, desde la pantalla.

async function listado(tx: Transaccion, ctx: ContextoDeHerramienta): Promise<ServidorMcp[]> {
  const filas = await repo.listarServidores(tx);
  const mias = new Map((await listarMias(tx, ctx)).map((c) => [c.cuenta.servidorId, c.cuenta.estado]));
  const administra = administraMcp(ctx);
  const comoSalida = (f: repo.FilaDeServidor) => comoServidor(f, { administra, miCuenta: mias.get(f.id) ?? null });
  const delCatalogo = Object.values(CATALOGO).map((c) => {
    const fila = filas.find((f) => f.catalogo === c.codigo);
    return fila ? comoSalida(fila) : sinActivar(c, administra);
  });
  return [...delCatalogo, ...filas.filter((f) => f.catalogo === null).map(comoSalida)];
}

async function salidaDe(tx: Transaccion, ctx: ContextoDeHerramienta, fila: repo.FilaDeServidor): Promise<ServidorMcp> {
  const cuenta = await miaEnServidor(tx, ctx, fila.id);
  return comoServidor(fila, { administra: administraMcp(ctx), miCuenta: cuenta?.estado ?? null });
}

const listar = (s: ServicioMcp) =>
  definirHerramienta('mcp_servidores_listar', {
    modulo: 'mcp',
    permiso: 'mcp:usar',
    criticidad: 'lectura',
    ayuda: AYUDAS_MCP.servidoresListar,
    async ejecutar(_args, ctx, tx) {
      return (await puerta(s, ctx, tx, {})) ?? exito({ items: await listado(tx, ctx) });
    },
  });

const activar = (s: ServicioMcp) =>
  definirHerramienta('mcp_servidor_activar', {
    modulo: 'mcp',
    permiso: 'mcp:administrar',
    criticidad: 'normal',
    ayuda: AYUDAS_MCP.servidorActivar,
    auditar: (a, datos) => ({ entidadTipo: 'mcp_servidor', entidadId: datos?.id ?? undefined, resumen: { catalogo: a.catalogo } }),
    async ejecutar(args, ctx, tx) {
      const no = await puerta(s, ctx, tx, { pantalla: true, administra: true });
      if (no) return no;
      const c = servidorDeCatalogo(args.catalogo);
      if (!c) return rechazo('no_encontrado', 'Ese servicio no está en el catálogo.');
      const fila = await repo.activarDeCatalogo(tx, { catalogo: c.codigo, nombre: c.nombre, operacionesNuevas: c.operacionesNuevas, usuarioId: ctx.usuarioId });
      return exito(await salidaDe(tx, ctx, fila));
    },
  });

type Alta = { ok: true; url: string; emisor: string } | Rechazo;

/** Comprueba el alta y averigua (sin registrar nada) dónde iniciarían sesión quienes lo conecten. */
async function revisarAlta(s: ServicioMcp, ctx: ContextoDeHerramienta, tx: Transaccion, direccion: string): Promise<Alta> {
  const no = await puerta(s, ctx, tx, { pantalla: true, administra: true, sale: true });
  if (no) return no;
  try {
    const url = validarUrlDeServidor(direccion, s.permitirLocales);
    if (await repo.buscarPorUrl(tx, url.href)) return rechazo('conflicto', 'Ese servidor ya está agregado.') as Rechazo;
    if ((await repo.contarAMedida(tx)) >= MAX_SERVIDORES_A_MEDIDA) return rechazo('conflicto', `Tu empresa ya tiene ${MAX_SERVIDORES_A_MEDIDA} servidores agregados a mano.`) as Rechazo;
    if (!s.descubrimientos.intentar(ctx.empresaId)) return rechazo('demasiados_intentos', 'Demasiados intentos de agregar servidores. Espera unos minutos.') as Rechazo;
    return await conLugar<Alta>(s, ctx, async () => {
      const red = { permitirLocales: s.permitirLocales };
      return { ok: true, url: url.href, emisor: await descubrirEmisor({ servidor: { url, hostsPermitidos: null, catalogo: null }, red, tiempoMs: s.tiempoMs }) };
    });
  } catch (error) {
    return comoRechazo(error);
  }
}

const resumenDeAlta = (nombre: string, url: string, emisor: string): string =>
  [
    `Agregarás el servidor «${lineaALaVista(nombre)}» para toda la empresa.`,
    `Dirección: ${lineaALaVista(url)}`,
    `Quien lo conecte iniciará sesión en: ${lineaALaVista(emisor)}`,
    'Lo que cada persona consulte o apruebe se enviará a ese servidor. La dirección y ese inicio de sesión quedan fijados.',
  ].join('\n');

const agregar = (s: ServicioMcp) => {
  /** El emisor que se mostró al confirmar: se guarda ESE, no lo que el servidor diga un instante después. */
  const aprobados = new WeakMap<Transaccion, string>();
  return definirHerramienta('mcp_servidor_agregar', {
    modulo: 'mcp',
    permiso: 'mcp:administrar',
    criticidad: 'critica',
    ayuda: AYUDAS_MCP.servidorAgregar,
    auditar: (_a, datos) => ({ entidadTipo: 'mcp_servidor', entidadId: datos?.id ?? undefined }),
    async resumir(args, ctx, tx) {
      const alta = await revisarAlta(s, ctx, tx, args.url);
      if (!alta.ok) return alta;
      aprobados.set(tx, alta.emisor);
      return { ok: true, resumen: { resumen: resumenDeAlta(args.nombre, alta.url, alta.emisor), huella: hashCanonico({ nombre: args.nombre, url: alta.url, emisor: alta.emisor }) } };
    },
    async ejecutar(args, ctx, tx) {
      const no = await puerta(s, ctx, tx, { pantalla: true, administra: true, sale: true });
      if (no) return no;
      const emisor = aprobados.get(tx);
      if (!emisor) return rechazo('error_interno', 'No se pudo confirmar el inicio de sesión del servidor.');
      const url = validarUrlDeServidor(args.url, s.permitirLocales).href;
      const fila = await repo.insertarAMedida(tx, { nombre: args.nombre, url, emisor, usuarioId: ctx.usuarioId });
      return fila ? exito(await salidaDe(tx, ctx, fila)) : rechazo('conflicto', 'Ese servidor ya está agregado.');
    },
  });
};

const editar = (s: ServicioMcp) =>
  definirHerramienta('mcp_servidor_editar', {
    modulo: 'mcp',
    permiso: 'mcp:administrar',
    criticidad: 'normal',
    ayuda: AYUDAS_MCP.servidorEditar,
    auditar: (a) => ({ entidadTipo: 'mcp_servidor', entidadId: a.id, resumen: { estado: a.estado ?? null, operacionesNuevas: a.operacionesNuevas ?? null } }),
    async ejecutar(args, ctx, tx) {
      const no = await puerta(s, ctx, tx, { pantalla: true, administra: true });
      if (no) return no;
      const { id, ...cambios } = args;
      if (Object.values(cambios).every((v) => v === undefined)) return rechazo('argumentos_invalidos', 'Indica al menos un cambio.');
      const fila = await repo.editarServidor(tx, id, cambios);
      return fila ? exito(await salidaDe(tx, ctx, fila)) : noExisteServidor();
    },
  });

export const herramientasDeServidores = (s: ServicioMcp): HerramientaRegistrada[] => [listar(s), activar(s), agregar(s), editar(s)];
