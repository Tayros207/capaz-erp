import { exito, MAXIMO_DE_EVENTOS_EN_LOTE_VER, rechazo } from '@capaz/shared';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { decodificarCursorPorInstante } from '../domain/cursor.js';
import { listarLotes, verLote } from '../repositories/lotes-de-pago.repository.js';
import { leerConfig } from '../repositories/pagos-config.repository.js';
import { listarEventos } from '../repositories/pagos-eventos.repository.js';
import { MODULO, propietarioDe } from './comun.js';
import { aLoteDto, ID_DE_LOTE_DE_EJEMPLO, noExisteLote, pagosDelLoteComoDtos } from './lotes-comun.js';
import { aEventoDePagoDto } from './pagos-mapeo.js';

// Lecturas de los lotes de pago. Nunca traen números de cuenta: solo banco, tipo, últimas 4 cifras y titular de cada pago.
// Con alcance «propios» solo se ven los lotes que armó la propia persona.

export const lotesListar = definirHerramienta('lotes_listar', {
  modulo: MODULO,
  permiso: 'registro:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Listar lotes de pago',
    paraQueSirve: 'Muestra los lotes de pago, del más reciente al más antiguo, por páginas: código, fecha, estado, moneda, total, cuántos pagos lleva y cuántos ya se pagaron.',
    cuandoUsarla: 'Para ver qué lotes están armados o exportados esperando el pago, y cuáles ya se cerraron.',
    campos: [
      { nombre: 'estado', queSeAnota: 'armado, exportado, cerrado o anulado (opcional).', ejemplo: 'exportado' },
      { nombre: 'desde', queSeAnota: 'Lotes de este día en adelante, AAAA-MM-DD (opcional).', ejemplo: '2026-12-01' },
      { nombre: 'hasta', queSeAnota: 'Lotes hasta este día, AAAA-MM-DD (opcional).', ejemplo: '2026-12-31' },
      { nombre: 'limite', queSeAnota: 'Cuántos por página, hasta 100 (por defecto 25).', ejemplo: '25' },
    ],
    ejemploTecleado: 'ver los lotes de pago exportados',
    ejemploHablado: 'qué lotes de pago están esperando',
    erroresComunes: ['El cursor de la página no es válido: vuelve a empezar desde la primera.', 'La fecha «desde» no puede ser posterior a «hasta».'],
    relacionadas: ['lote_ver', 'lote_armar', 'pagos_listar'],
  },
  async ejecutar(args, ctx, tx) {
    const cursor = args.cursor ? decodificarCursorPorInstante(args.cursor) : null;
    if (args.cursor && !cursor) return rechazo('argumentos_invalidos', 'El cursor no es válido.');
    const r = await listarLotes(tx, ctx, { limite: args.limite, cursor, estado: args.estado, desde: args.desde, hasta: args.hasta }, propietarioDe(ctx));
    return exito({ items: r.items.map(aLoteDto), siguiente: r.siguiente });
  },
});

export const loteVer = definirHerramienta('lote_ver', {
  modulo: MODULO,
  permiso: 'registro:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Ver un lote de pagos',
    paraQueSirve: 'Muestra un lote con sus pagos (proveedor, monto, banco y últimas 4 cifras de la cuenta, estado) y su historial: quién lo armó, exportó o pagó, cuándo y por qué. No muestra números de cuenta.',
    cuandoUsarla: 'Para saber qué falta pagar de un lote y quién hizo cada paso.',
    campos: [{ nombre: 'id', queSeAnota: 'Identificador del lote.', ejemplo: ID_DE_LOTE_DE_EJEMPLO }],
    ejemploTecleado: 'ver el lote LOT-2026-0001',
    ejemploHablado: 'qué falta pagar del lote de hoy',
    erroresComunes: ['El lote no existe, es de otra empresa o no lo armaste tú.'],
    relacionadas: ['lotes_listar', 'lote_exportar', 'pago_marcar_pagado'],
  },
  async ejecutar(args, ctx, tx) {
    const lote = await verLote(tx, ctx, args.id, propietarioDe(ctx));
    if (!lote) return noExisteLote();
    const config = await leerConfig(tx, ctx);
    const hechos = await listarEventos(tx, ctx, { limite: MAXIMO_DE_EVENTOS_EN_LOTE_VER, cursor: null, loteId: lote.id });
    return exito({ lote: aLoteDto(lote), pagos: await pagosDelLoteComoDtos(tx, ctx, lote.id, config), eventos: hechos.items.map(aEventoDePagoDto) });
  },
});
