import { exito, rechazo, type EstadoDePedido, type EtapaDePedidoDto } from '@capaz/shared';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { activasDeEstado, destinoAlArchivar, hayLugarParaOtra, notaDeCambioDeEtapa, ordenConEtapaEn, problemaParaArchivar } from '../domain/etapas.js';
import {
  archivarEtapa,
  asegurarEtapas,
  bloquearEtapas,
  comoEtapaViva,
  crearEtapa,
  guardarPosiciones,
  listarEtapas,
  pasarPedidosAbiertos,
  renombrarEtapa,
  verEtapa,
  type EtapaGuardada,
} from '../repositories/etapas.repository.js';
import type { ContextoDeHerramienta } from '../../../core/herramientas/tipos.js';
import { MODULO } from './comunes.js';

// Configuración de las etapas de producción: ver (y crear las de partida), crear o corregir, archivar.
// Mover un pedido de etapa es otra herramienta: `pedido_cambiar_etapa`.

const ID_DE_EJEMPLO = '0192f0c4-7b1e-7000-8000-000000000001';
const NO_EXISTE_ETAPA = 'No existe esa etapa.';

export const aEtapaDto = (e: EtapaGuardada): EtapaDePedidoDto => ({ id: e.id, nombre: e.nombre, estado: e.estado as EtapaDePedidoDto['estado'], posicion: e.posicion, activa: e.activa });

const yaExiste = (nombre: string) => rechazo('conflicto', `Ya existe una etapa llamada «${nombre}».`);

/** Las etapas activas de un estado, en su orden, con la guardada para que el lugar sea el real. */
const idsDeEstado = async (tx: Transaccion, ctx: ContextoDeHerramienta, estado: EstadoDePedido): Promise<string[]> =>
  activasDeEstado((await listarEtapas(tx, ctx)).map(comoEtapaViva), estado).map((e) => e.id);

export const pedidoEtapasListar = definirHerramienta('pedido_etapas_listar', {
  modulo: MODULO,
  permiso: 'ordenes:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Ver las etapas de producción',
    paraQueSirve: 'Muestra las etapas por las que pasa un pedido (por ejemplo diseño, prueba de color, impresión y acabado), cada una dentro de su estado y en su orden. La primera vez deja listas las de partida.',
    cuandoUsarla: 'Cuando quieres armar el tablero de producción o saber qué etapas tiene la empresa.',
    campos: [{ nombre: 'incluirArchivadas', queSeAnota: 'true para ver también las etapas archivadas (opcional).', ejemplo: 'false' }],
    ejemploTecleado: 'ver las etapas de producción',
    ejemploHablado: 'qué etapas tiene el tablero de producción',
    erroresComunes: ['El módulo de pedidos no está activo: no se pueden crear las etapas de partida.'],
    relacionadas: ['pedido_cambiar_etapa', 'pedido_etapa_guardar'],
  },
  async ejecutar(args, ctx, tx) {
    let filas = await listarEtapas(tx, ctx, args.incluirArchivadas);
    if (filas.length === 0) {
      // Una empresa sin etapas no puede quedar sin tablero: las de partida se crean la primera vez que se piden.
      await bloquearEtapas(tx, ctx);
      if ((await asegurarEtapas(tx, ctx)) > 0) filas = await listarEtapas(tx, ctx, args.incluirArchivadas);
    }
    return exito({ items: filas.map(aEtapaDto) });
  },
});

export const pedidoEtapaGuardar = definirHerramienta('pedido_etapa_guardar', {
  modulo: MODULO,
  permiso: 'ordenes:configurar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Crear o corregir una etapa de producción',
    paraQueSirve: 'Crea una etapa nueva dentro de un estado del pedido (confirmado, en proceso, listo o entregado) o cambia el nombre o el lugar de una que ya existe. El estado de una etapa no se cambia después.',
    cuandoUsarla: 'Cuando el taller tiene un paso que no está en el tablero, o quieres ordenarlos distinto.',
    campos: [
      { nombre: 'id', queSeAnota: 'Identificador de la etapa que se corrige; sin él se crea una nueva (opcional).', ejemplo: ID_DE_EJEMPLO },
      { nombre: 'nombre', queSeAnota: 'Nombre de la etapa, hasta 60 letras.', ejemplo: 'Troquelado' },
      { nombre: 'estado', queSeAnota: 'Solo al crear: confirmado, en_proceso, listo o entregado.', ejemplo: 'en_proceso' },
      { nombre: 'posicion', queSeAnota: 'Lugar entre las etapas de su estado, desde 0 (opcional).', ejemplo: '2' },
    ],
    ejemploTecleado: 'agregar la etapa Troquelado en proceso',
    ejemploHablado: 'crea la etapa troquelado',
    erroresComunes: ['Ya existe una etapa con ese nombre.', 'Para crear una etapa indica su nombre y su estado.', 'Tu acceso a pedidos no permite configurar las etapas.'],
    relacionadas: ['pedido_etapas_listar', 'pedido_etapa_archivar'],
  },
  auditar: (a, d) => ({ entidadTipo: 'pedido_etapa', entidadId: d?.id, resumen: { estado: d?.estado ?? null, activa: d?.activa ?? null } }),
  async ejecutar(args, ctx, tx) {
    await bloquearEtapas(tx, ctx);
    await asegurarEtapas(tx, ctx);
    const todas = (await listarEtapas(tx, ctx, true)).map(comoEtapaViva);
    if (!args.id) {
      if (!hayLugarParaOtra(todas)) return rechazo('conflicto', 'Ya hay demasiadas etapas activas: archiva alguna antes de crear otra.');
      const estado = args.estado!;
      const lugar = activasDeEstado(todas, estado).length;
      const r = await crearEtapa(tx, ctx, { nombre: args.nombre!, estado, posicion: lugar });
      if ('conflicto' in r) return yaExiste(r.conflicto.nombre);
      if (args.posicion !== undefined) await guardarPosiciones(tx, ctx, ordenConEtapaEn([...(await idsDeEstado(tx, ctx, estado)).filter((i) => i !== r.etapa.id), r.etapa.id], r.etapa.id, args.posicion));
      return exito(aEtapaDto((await verEtapa(tx, ctx, r.etapa.id))!));
    }
    const actual = await verEtapa(tx, ctx, args.id);
    if (!actual) return rechazo('no_encontrado', NO_EXISTE_ETAPA);
    if (!actual.activa) return rechazo('conflicto', `La etapa «${actual.nombre}» está archivada: crea una nueva en su lugar.`);
    if (args.estado !== undefined && args.estado !== actual.estado) {
      return rechazo('conflicto', 'El estado de una etapa no se cambia: crea otra en el estado que quieres y archiva esta.');
    }
    if (args.nombre !== undefined && args.nombre !== actual.nombre) {
      const r = await renombrarEtapa(tx, ctx, actual, args.nombre);
      if ('conflicto' in r) return yaExiste(r.conflicto.nombre);
    }
    if (args.posicion !== undefined) await guardarPosiciones(tx, ctx, ordenConEtapaEn(await idsDeEstado(tx, ctx, comoEtapaViva(actual).estado), actual.id, args.posicion));
    return exito(aEtapaDto((await verEtapa(tx, ctx, actual.id))!));
  },
});

export const pedidoEtapaArchivar = definirHerramienta('pedido_etapa_archivar', {
  modulo: MODULO,
  permiso: 'ordenes:configurar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Archivar una etapa de producción',
    paraQueSirve: 'Quita una etapa del tablero. Los pedidos abiertos que estaban en ella pasan, con su historial, a la primera etapa que queda de su estado. No se borra. No se puede archivar la única etapa de un estado.',
    cuandoUsarla: 'Cuando el taller ya no usa un paso.',
    campos: [{ nombre: 'id', queSeAnota: 'Identificador de la etapa.', ejemplo: ID_DE_EJEMPLO }],
    ejemploTecleado: 'archivar la etapa Troquelado',
    ejemploHablado: 'quita la etapa troquelado',
    erroresComunes: ['Es la única etapa de su estado: crea otra antes.', 'La etapa ya está archivada.', 'Tu acceso a pedidos no permite configurar las etapas.'],
    relacionadas: ['pedido_etapas_listar', 'pedido_etapa_guardar'],
  },
  auditar: (_a, d) => ({ entidadTipo: 'pedido_etapa', entidadId: d?.etapa.id, resumen: { pedidosMovidos: d?.pedidosMovidos ?? null } }),
  async ejecutar(args, ctx, tx) {
    await bloquearEtapas(tx, ctx);
    await asegurarEtapas(tx, ctx);
    const etapa = await verEtapa(tx, ctx, args.id, 'actualizar');
    if (!etapa) return rechazo('no_encontrado', NO_EXISTE_ETAPA);
    const todas = (await listarEtapas(tx, ctx, true)).map(comoEtapaViva);
    const viva = comoEtapaViva(etapa);
    const problema = problemaParaArchivar(viva, todas);
    if (problema) return rechazo('conflicto', problema);
    const destino = destinoAlArchivar(viva, todas)!;
    const eraLaPrimera = activasDeEstado(todas, viva.estado)[0]!.id === viva.id;
    const pedidosMovidos = await pasarPedidosAbiertos(tx, ctx, { de: viva, a: destino, eraLaPrimera, nota: notaDeCambioDeEtapa(viva.nombre, destino.nombre) });
    const archivada = await archivarEtapa(tx, ctx, viva.id);
    // Las que quedan se vuelven a numerar desde 0 para que no quede un hueco.
    await guardarPosiciones(tx, ctx, await idsDeEstado(tx, ctx, viva.estado));
    return exito({ etapa: aEtapaDto(archivada), destino: aEtapaDto((await verEtapa(tx, ctx, destino.id))!), pedidosMovidos });
  },
});

export const HERRAMIENTAS_DE_CONFIGURACION_DE_ETAPAS = [pedidoEtapasListar, pedidoEtapaGuardar, pedidoEtapaArchivar];
