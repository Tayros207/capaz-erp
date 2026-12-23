import { exito, rechazo, type Respuesta } from '@capaz/shared';
import type { ContextoDeHerramienta, HerramientaRegistrada } from '../herramientas/tipos.js';
import { disponibles } from './catalogo-del-turno.js';
import { esquemaParaElModelo } from './esquema-limpio.js';
import type { ModoDeEscritura } from '@capaz/shared';
import { flujosDeLaHerramienta, flujosDelModulo } from './guia-del-erp.js';
import { PANTALLAS_DEL_NUCLEO } from './pantallas-del-nucleo.js';
import { MAXIMO_DE_RESULTADO } from './recorte.js';
import { etiquetaDeArea, resolverArea } from './nombres-de-area.js';
import { politicaDe, type Politica } from './politica.js';
import type { NombresDeArea } from './tipos-del-turno.js';

// Lo que responden `software_mapa` y `herramienta_describir`. Solo hablan de lo que ESTA persona puede usar con la política
// de este turno: lo demás no existe para el modelo (y tampoco se le confirma que exista).

const comoTexto = (x: unknown): string | undefined => (typeof x === 'string' && x.trim() !== '' ? x.trim() : undefined);
const objeto = (x: unknown): Record<string, unknown> => (x !== null && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {});

/** Las áreas que la persona ve: las que tienen algo que hacer y las que puede abrir aunque todavía no den ninguna herramienta. */
function codigosDeAreas(lista: readonly HerramientaRegistrada[], ctx: ContextoDeHerramienta, nombres?: NombresDeArea): string[] {
  const abiertas = ctx.modulos.filter((m) => m.puedeEntrar && nombres?.[m.codigo]).map((m) => m.codigo);
  return [...new Set([...lista.map((h) => h.modulo), ...abiertas])].sort();
}

/** Pantallas de un módulo que la web además esconde a quien no administra (`web/src/modules/personal/marco.tsx`). */
const RESERVADAS: readonly { modulo: string; pantalla: string; permiso: string }[] = [{ modulo: 'personal', pantalla: 'Pagos', permiso: 'personal:pagos' }];

function pantallasVisibles(modulo: string, pantallas: readonly string[], ctx: ContextoDeHerramienta): string[] {
  const escribe = ctx.modulos.some((m) => m.codigo === modulo && m.puedeEscribir);
  const administra = (permiso: string) => escribe && ctx.permisos.some((p) => p === permiso) && (ctx.rol === 'owner' || ctx.rol === 'admin');
  return pantallas.filter((p) => RESERVADAS.every((r) => r.modulo !== modulo || r.pantalla !== p || administra(r.permiso)));
}

/** Módulos cuyas herramientas están registradas en otra área. */
const HERRAMIENTAS_EN: Readonly<Record<string, string>> = { webhooks: 'Sus herramientas están en el área «core».' };

/** Qué es el área y qué pantallas tiene. Las del núcleo no salen de un manifiesto: están en `pantallas-del-nucleo.ts`. */
function fichaDeArea(modulo: string, ctx: ContextoDeHerramienta, nombres?: NombresDeArea): Record<string, unknown> {
  if (modulo === 'core') return { pantallas: PANTALLAS_DEL_NUCLEO.filter((p) => p.permiso === null || ctx.permisos.includes(p.permiso)).map((p) => `${p.nombre}: ${p.paraQue}`) };
  const d = nombres?.[modulo];
  const pantallas = pantallasVisibles(modulo, d?.pantallas ?? [], ctx);
  return { ...(d && { nombre: d.nombre }), ...(d?.descripcion && { descripcion: d.descripcion }), ...(pantallas.length > 0 && { pantallas }), ...(HERRAMIENTAS_EN[modulo] && { nota: HERRAMIENTAS_EN[modulo] }) };
}

/**
 * El mapa sin «modulo». Con los nombres de todas las herramientas si caben en un resultado; si no (quien tiene casi todo), solo
 * cuántas hay en cada área: recortado, las últimas áreas desaparecerían y el asistente creería que no existen.
 */
function mapaDeAreas(codigos: readonly string[], lista: readonly HerramientaRegistrada[], nombres?: NombresDeArea): Respuesta<unknown> {
  const areas = (conNombres: boolean) => codigos.map((m) => {
    const suyas = lista.filter((h) => h.modulo === m).map((h) => h.nombre);
    return { modulo: m, ...(nombres?.[m] && { nombre: nombres[m].nombre, descripcion: nombres[m].descripcion }), ...(conNombres ? { herramientas: suyas } : { cuantasHerramientas: suyas.length }) };
  });
  const completo = exito({ areas: areas(true) });
  return JSON.stringify(completo).length <= MAXIMO_DE_RESULTADO ? completo : exito({ areas: areas(false), comoSeguir: 'Para ver las herramientas de un área, pide este mapa con su «modulo».' });
}

export function mapaDelSoftware(herramientas: readonly HerramientaRegistrada[], ctx: ContextoDeHerramienta, modo: ModoDeEscritura, argumentos: unknown, nombres?: NombresDeArea): Respuesta<unknown> {
  const lista = disponibles(herramientas, ctx, modo);
  const codigos = codigosDeAreas(lista, ctx, nombres);
  const pedido = comoTexto(objeto(argumentos).modulo);
  if (!pedido) return mapaDeAreas(codigos, lista, nombres);
  const resuelta = resolverArea(pedido, codigos, nombres);
  const todas = codigos.map((c) => etiquetaDeArea(c, nombres)).join(', ');
  if (resuelta && 'varias' in resuelta) return rechazo('argumentos_invalidos', `«${pedido}» reúne varias áreas: ${resuelta.varias.map((c) => etiquetaDeArea(c, nombres)).join(', ')}. Pide una de ellas por su código.`);
  const modulo = resuelta?.codigo ?? pedido;
  if (!codigos.includes(modulo)) return rechazo('no_encontrado', `No hay herramientas disponibles en «${pedido}» para esta persona. Las áreas disponibles son: ${todas}.`);
  const deEsa = lista.filter((h) => h.modulo === modulo);
  const flujos = flujosDelModulo(modulo).map((f) => ({ cuando: f.cuando, efecto: f.efecto }));
  return exito({ modulo, ...fichaDeArea(modulo, ctx, nombres), herramientas: deEsa.map((h) => ({ nombre: h.nombre, paraQueSirve: h.ayuda.paraQueSirve, cambiaDatos: h.criticidad !== 'lectura' })), ...(flujos.length > 0 && { flujosEntreAreas: flujos }) });
}

export function describirHerramienta(herramientas: readonly HerramientaRegistrada[], ctx: ContextoDeHerramienta, modo: ModoDeEscritura, argumentos: unknown): Respuesta<unknown> {
  const nombre = comoTexto(objeto(argumentos).nombre);
  if (!nombre) return rechazo('argumentos_invalidos', 'Indica el nombre de la herramienta.');
  const h = disponibles(herramientas, ctx, modo).find((x) => x.nombre === nombre);
  // El mismo mensaje exista o no: no se confirma que una herramienta a la que no tiene acceso existe.
  if (!h) return rechazo('no_encontrado', `No encontré la herramienta «${nombre}» o no tienes acceso a ella.`);
  return exito({
    nombre: h.nombre,
    titulo: h.ayuda.titulo,
    paraQueSirve: h.ayuda.paraQueSirve,
    cuandoUsarla: h.ayuda.cuandoUsarla,
    ejemploTecleado: h.ayuda.ejemploTecleado,
    // Qué se anota en cada campo, en qué unidad y con un ejemplo: el esquema solo dice el tipo, y sin esto el modelo adivina (céntimos o soles, el código del tipo de comprobante…).
    ...(h.ayuda.campos.length > 0 && { campos: h.ayuda.campos }),
    erroresComunes: h.ayuda.erroresComunes,
    cambiaDatos: h.criticidad !== 'lectura',
    queHaceElAsistente: queHaceElAsistente(politicaDe(h, {}, modo)),
    ...(h.ayuda.relacionadas && h.ayuda.relacionadas.length > 0 && { relacionadas: h.ayuda.relacionadas }),
    ...(flujosDeLaHerramienta(h.nombre).length > 0 && { alUsarlaEnElSistema: flujosDeLaHerramienta(h.nombre).map((f) => f.efecto) }),
    argumentos: esquemaParaElModelo(h.nombre, h.entrada),
  });
}

/** Cómo se comporta el asistente con esta herramienta: lo decide el código, no el modelo; aquí solo se le explica. */
function queHaceElAsistente(p: Politica): string {
  if (p === 'directo') return 'La haces tú al momento y queda anotada en la bitácora del asistente.';
  if (p === 'dinero') return 'La haces tú si cumple las guardas de dinero (hasta el tope por operación, con la fecha de hoy, sin repetir una igual); si no, queda como borrador para que una persona la apruebe.';
  if (p === 'confirmada') return 'Es crítica: la primera llamada solo pide confirmación; si la persona de verdad lo quiere, repites exactamente la misma llamada en tu siguiente paso.';
  if (p === 'borrador') return 'Queda como borrador para que una persona la apruebe: no digas que está hecha.';
  return 'No puedes hacerla: explícale a la persona qué pantalla la hace.';
}
