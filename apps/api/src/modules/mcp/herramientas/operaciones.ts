import { exito, rechazo, type OperacionMcp } from '@capaz/shared';
import { definirHerramienta, type ContextoDeHerramienta, type HerramientaRegistrada } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { AYUDAS_MCP } from '../ayudas.js';
import { revisarOperacion, RevisionInvalida, type OperacionFijada } from '../domain/clasificacion.js';
import { clasificarFila, definicionIntegra, veredictoDeFila, type ReglasDelServidor } from '../domain/veredicto-de-fila.js';
import { conCuenta } from '../conectado.js';
import { comoRechazo, conLugar } from '../fallos.js';
import { cuentaUsable } from '../llamada.js';
import { comoOperacion, conTopeDeEsquemas, paraElAsistente } from '../mapeo.js';
import { fijarListado, type SinFijar } from '../operaciones-fijadas.js';
import { puerta, type Rechazo } from '../puerta.js';
import { registrarUso } from '../repositories/cuentas.js';
import * as repo from '../repositories/operaciones.js';
import type { ServicioMcp } from '../servicio.js';
import { buscarListo, type ServidorListo } from '../servidor-listo.js';

// Las operaciones de un servidor. El listado y la revisión son de toda la empresa: pedirlo al servidor y revisar es
// solo de un administrador, desde la pantalla. Al asistente solo le llega el texto del servidor de las que revisó un
// administrador (`paraElAsistente`); la pantalla las ve todas.

const reglasDe = (s: ServidorListo): ReglasDelServidor => ({ catalogo: s.resuelto.catalogo, operacionesNuevas: s.resuelto.operacionesNuevas });

function comoSalida(fila: repo.FilaDeOperacion, reglas: ReglasDelServidor): OperacionMcp {
  const datos = { definicion: definicionIntegra(fila), revisadaPor: fila.revisadaPor, revisadaEn: fila.revisadaEn };
  return comoOperacion(veredictoDeFila(fila, reglas), datos, reglas.catalogo);
}

/** Pide `tools/list` con la cuenta del administrador y lo fija. */
async function refrescar(s: ServicioMcp, ctx: ContextoDeHerramienta, tx: Transaccion, srv: ServidorListo): Promise<{ ok: true; sinFijar: SinFijar[] } | Rechazo> {
  const no = await puerta(s, ctx, tx, { pantalla: true, administra: true, sale: true });
  if (no) return no;
  if (!s.refrescos.intentar(ctx.empresaId)) return rechazo('demasiados_intentos', 'La lista se actualizó muchas veces seguidas. Espera unos minutos.') as Rechazo;
  const suya = await cuentaUsable(tx, ctx, srv.fila.id);
  if (!suya.ok) return suya;
  try {
    // El uso se anota dentro del lugar: ninguna segunda conexión de la base sin cupo (ver `consultarAhora`).
    const publicadas = await conLugar(s, ctx, async () => {
      const lista = await conCuenta(s, ctx, tx, { servidor: srv, cuentaId: suya.cuenta.id }, (c) => c.listarOperaciones());
      await s.enOtraTransaccion(ctx, (otra) => registrarUso(otra, ctx, suya.cuenta.id)).catch(() => undefined);
      return { ok: true as const, lista };
    });
    if (!publicadas.ok) return publicadas;
    const sinFijar = await fijarListado(tx, srv.fila.id, publicadas.lista, reglasDe(srv));
    return { ok: true, sinFijar };
  } catch (error) {
    return comoRechazo(error);
  }
}

async function listado(tx: Transaccion, ctx: ContextoDeHerramienta, srv: ServidorListo, sinFijar: readonly SinFijar[]) {
  const reglas = reglasDe(srv);
  const filas = await repo.listarOperaciones(tx, srv.fila.id);
  const fijadas = filas.map((f) => comoSalida(f, reglas));
  const sueltas = sinFijar.map((x) => comoOperacion(x.veredicto, { definicion: x.definicion, revisadaPor: null, revisadaEn: null }, reglas.catalogo));
  const todas = [...fijadas, ...sueltas];
  // Solo la pantalla (donde un administrador revisa) ve el texto de las que nadie revisó; al asistente no le llega.
  const vistas = ctx.canal === 'ui' ? todas : todas.flatMap((o) => paraElAsistente(o, reglas.catalogo) ?? []);
  const ultima = filas.reduce<Date | null>((max, f) => (max === null || f.vistaEn > max ? f.vistaEn : max), null);
  return exito({ items: conTopeDeEsquemas(vistas), vistasEn: ultima?.toISOString() ?? null });
}

const listar = (s: ServicioMcp) =>
  definirHerramienta('mcp_operaciones_listar', {
    modulo: 'mcp',
    permiso: 'mcp:usar',
    criticidad: 'lectura',
    // Nombres, descripciones y esquemas que publicó el servidor: frena, pero deja consultar ESE servidor («listar y consultar»).
    contenidoExterno: 'definiciones',
    ayuda: AYUDAS_MCP.operacionesListar,
    auditar: (a) => ({ entidadTipo: 'mcp_servidor', entidadId: a.servidorId, resumen: { refrescar: a.refrescar } }),
    async ejecutar(args, ctx, tx) {
      const no = await puerta(s, ctx, tx, {});
      if (no) return no;
      const encontrado = await buscarListo(s, tx, args.servidorId, { activo: args.refrescar });
      if (!encontrado.ok) return encontrado;
      if (!args.refrescar) return listado(tx, ctx, encontrado.servidor, []);
      const r = await refrescar(s, ctx, tx, encontrado.servidor);
      return r.ok ? listado(tx, ctx, encontrado.servidor, r.sinFijar) : r;
    },
  });

type Decision = { hashEsquema: string; clasificacion: OperacionFijada['clasificacion']; estado: OperacionFijada['estado'] };

/** La revisión se decide sobre la definición guardada, y es esa misma la que queda revisada. */
async function revisarFila(tx: Transaccion, ctx: ContextoDeHerramienta, srv: ServidorListo, nombre: string, d: Decision) {
  const fila = await repo.buscarOperacion(tx, srv.fila.id, nombre, true);
  if (!fila) return rechazo('no_encontrado', 'Esa operación no está en la lista: actualízala primero.');
  const definicion = definicionIntegra(fila);
  if (!definicion) return rechazo('conflicto', 'La definición guardada no coincide con su huella: actualiza la lista desde el servidor.');
  const reglas = reglasDe(srv);
  try {
    const r = revisarOperacion(clasificarFila(definicion, fila, reglas), { hashVisto: d.hashEsquema, clasificacion: d.clasificacion, estado: d.estado }, ctx.usuarioId);
    const nueva = await repo.guardarRevision(tx, fila.id, { clasificacion: r.clasificacion, estado: r.estado, revisadaPor: ctx.usuarioId });
    return exito(comoSalida(nueva, reglas));
  } catch (error) {
    if (error instanceof RevisionInvalida) return rechazo('conflicto', error.message);
    throw error;
  }
}

const revisar = (s: ServicioMcp) =>
  definirHerramienta('mcp_operacion_revisar', {
    modulo: 'mcp',
    permiso: 'mcp:administrar',
    criticidad: 'normal',
    contenidoExterno: true,
    ayuda: AYUDAS_MCP.operacionRevisar,
    auditar: (a) => ({ entidadTipo: 'mcp_operacion', entidadId: a.servidorId, resumen: { operacion: a.nombre, clasificacion: a.clasificacion, estado: a.estado, huella: a.hashEsquema } }),
    async ejecutar(args, ctx, tx) {
      const no = await puerta(s, ctx, tx, { pantalla: true, administra: true });
      if (no) return no;
      const encontrado = await buscarListo(s, tx, args.servidorId, { activo: false });
      return encontrado.ok ? revisarFila(tx, ctx, encontrado.servidor, args.nombre, args) : encontrado;
    },
  });

export const herramientasDeOperaciones = (s: ServicioMcp): HerramientaRegistrada[] => [listar(s), revisar(s)];
