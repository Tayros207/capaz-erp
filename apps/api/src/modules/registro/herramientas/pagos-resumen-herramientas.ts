import { exito, MONEDAS_DE_PAGO, rechazo } from '@capaz/shared';
import { hoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { decodificarCursorPorInstante } from '../domain/cursor.js';
import { inicioDeSemana, rangoDeGasto } from '../domain/pagos-resumen.js';
import { listarEventos } from '../repositories/pagos-eventos.repository.js';
import { gastoPorCategoria, sumasPorMoneda, sumasVacias } from '../repositories/pagos-resumen.repository.js';
import { exigirAlcanceTotal, MODULO } from './comun.js';
import { ID_DE_LOTE_DE_EJEMPLO } from './lotes-comun.js';
import { ID_DE_PAGO_DE_EJEMPLO } from './pagos-comun.js';
import { aEventoDePagoDto } from './pagos-mapeo.js';

// El resumen de los pagos a proveedores y su historial. Suman o listan lo de toda la empresa: con alcance «propios» no se entregan.

export const pagosResumen = definirHerramienta('pagos_resumen', {
  modulo: MODULO,
  permiso: 'registro:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Resumen de pagos a proveedores',
    paraQueSirve: 'Resume, por moneda: lo pendiente por aprobar, lo aprobado sin pagar, lo que está en un lote, lo pagado hoy y en lo que va de la semana (de lunes a hoy, en el día de la empresa) y lo vencido. Además, lo pagado por categoría entre dos fechas (por defecto, lo que va del mes). Las deudas no llevan categoría: se usa la del movimiento de cada pago.',
    cuandoUsarla: 'Para saber cuánto falta aprobar y pagar y cuánto salió esta semana, antes de armar un lote.',
    campos: [
      { nombre: 'desde', queSeAnota: 'Primer día del gasto por categoría, AAAA-MM-DD (opcional: el 1 del mes).', ejemplo: '2026-12-01' },
      { nombre: 'hasta', queSeAnota: 'Último día del gasto por categoría, AAAA-MM-DD (opcional: hoy).', ejemplo: '2026-12-15' },
    ],
    ejemploTecleado: 'resumen de pagos a proveedores',
    ejemploHablado: 'cuánto hemos pagado esta semana a proveedores',
    erroresComunes: ['Tu acceso es solo a tus propios registros: el resumen suma lo de toda la empresa.', 'La fecha «desde» no puede ser posterior a «hasta».'],
    relacionadas: ['pagos_listar', 'lotes_listar', 'pagos_historial'],
  },
  async ejecutar(a, ctx, tx) {
    const sinAlcance = exigirAlcanceTotal(ctx);
    if (sinAlcance) return sinAlcance;
    const hoy = await hoyDeLaEmpresa(tx);
    const semanaDesde = inicioDeSemana(hoy.dia);
    const gasto = rangoDeGasto(hoy.dia, a.desde, a.hasta);
    const sumas = await sumasPorMoneda(tx, ctx, { hoy: hoy.dia, semanaDesde, zona: hoy.zona });
    return exito({
      hoy: hoy.dia,
      semanaDesde,
      gastoDesde: gasto.desde,
      gastoHasta: gasto.hasta,
      monedas: MONEDAS_DE_PAGO.map((moneda) => {
        const s = sumas.get(moneda) ?? sumasVacias();
        return { moneda, pendientePorAprobar: s.pendiente, aprobadoSinPagar: s.aprobado, enLote: s.enLote, pagadoHoy: s.pagadoHoy, pagadoEstaSemana: s.pagadoEstaSemana, vencidos: s.vencidos };
      }),
      gastoPorCategoria: await gastoPorCategoria(tx, ctx, { ...gasto, zona: hoy.zona }),
    });
  },
});

export const pagosHistorial = definirHerramienta('pagos_historial', {
  modulo: MODULO,
  permiso: 'registro:pagos_aprobar',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Historial de pagos',
    paraQueSirve: 'Lista los hechos que nadie puede editar (programado, aprobado, en lote, exportado, pagado, fallo, cuenta verificada, límites cambiados…) del más reciente al más antiguo, por páginas: quién, cuándo, de qué estado a cuál y por qué. Filtra por pago, lote, persona, acción o fechas. Nunca trae números de cuenta.',
    cuandoUsarla: 'Para revisar quién aprobó, exportó o pagó algo, o para una auditoría de pagos.',
    campos: [
      { nombre: 'pagoId', queSeAnota: 'Solo los hechos de ese pago (opcional).', ejemplo: ID_DE_PAGO_DE_EJEMPLO },
      { nombre: 'loteId', queSeAnota: 'Solo los hechos de ese lote y de sus pagos (opcional).', ejemplo: ID_DE_LOTE_DE_EJEMPLO },
      { nombre: 'hechoPor', queSeAnota: 'Solo lo que hizo esa persona, por su identificador (opcional).', ejemplo: 'u_8f3a' },
      { nombre: 'entidad', queSeAnota: 'pago, lote, cuenta o config (opcional).', ejemplo: 'pago' },
      { nombre: 'accion', queSeAnota: 'programado, aprobado, en_lote, exportado, pagado, fallo… (opcional).', ejemplo: 'exportado' },
      { nombre: 'desde', queSeAnota: 'Desde este día de la empresa, AAAA-MM-DD (opcional).', ejemplo: '2026-12-01' },
      { nombre: 'hasta', queSeAnota: 'Hasta este día de la empresa, AAAA-MM-DD (opcional).', ejemplo: '2026-12-15' },
      { nombre: 'limite', queSeAnota: 'Cuántos por página, hasta 100 (por defecto 25).', ejemplo: '25' },
    ],
    ejemploTecleado: 'ver qué se exportó esta semana',
    ejemploHablado: 'quién aprobó los pagos de ayer',
    erroresComunes: ['Solo quien aprueba pagos o configura Dinero ve el historial completo.', 'El cursor de la página no es válido: vuelve a empezar desde la primera.', 'La fecha «desde» no puede ser posterior a «hasta».'],
    relacionadas: ['pago_ver', 'lote_ver', 'pagos_resumen'],
  },
  async ejecutar(a, ctx, tx) {
    const sinAlcance = exigirAlcanceTotal(ctx);
    if (sinAlcance) return sinAlcance;
    const cursor = a.cursor ? decodificarCursorPorInstante(a.cursor) : null;
    if (a.cursor && !cursor) return rechazo('argumentos_invalidos', 'El cursor no es válido.');
    const hoy = a.desde || a.hasta ? await hoyDeLaEmpresa(tx) : null;
    const r = await listarEventos(tx, ctx, { limite: a.limite, cursor, pagoId: a.pagoId, loteId: a.loteId, usuarioId: a.hechoPor, entidad: a.entidad, accion: a.accion, desde: a.desde, hasta: a.hasta, zona: hoy?.zona });
    return exito({ items: r.items.map(aEventoDePagoDto), siguiente: r.siguiente });
  },
});
