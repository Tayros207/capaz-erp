import { exito, MAXIMO_DE_EVENTOS_EN_PAGO_VER, rechazo } from '@capaz/shared';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { decodificarCursorPorInstante } from '../domain/cursor.js';
import { leerConfig } from '../repositories/pagos-config.repository.js';
import { eventosDePago } from '../repositories/pagos-eventos.repository.js';
import { listarPagos, verPago } from '../repositories/pagos.repository.js';
import { MODULO, propietarioDe } from './comun.js';
import { ID_DE_PAGO_DE_EJEMPLO, ID_DE_PROVEEDOR_DE_EJEMPLO, noExistePago } from './pagos-comun.js';
import { aConfigDePagosDto, aEventoDePagoDto, aPagoDto } from './pagos-mapeo.js';

// Lecturas de los pagos a proveedores. Con alcance «propios» solo se ven los pagos que programó la propia persona (R4).
// Ninguna escribe: la configuración sin fila se muestra con los valores iniciales sin crearla.

export const pagosListar = definirHerramienta('pagos_listar', {
  modulo: MODULO,
  permiso: 'registro:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Listar pagos a proveedores',
    paraQueSirve: 'Muestra la bandeja de pagos a proveedores, del más reciente al más antiguo, por páginas: estado, monto, vencimiento, cuenta de destino (sin número) y quiénes aprobaron.',
    cuandoUsarla: 'Para ver qué pagos faltan aprobar, cuáles están aprobados o ya pagados, y los de un proveedor o de un rango de fechas.',
    campos: [
      { nombre: 'estado', queSeAnota: 'pendiente, aprobado, en_lote, pagado, rechazado o anulado (opcional).', ejemplo: 'pendiente' },
      { nombre: 'proveedorId', queSeAnota: 'Solo los pagos de ese proveedor (opcional).', ejemplo: ID_DE_PROVEEDOR_DE_EJEMPLO },
      { nombre: 'desde', queSeAnota: 'Vencimiento desde este día, AAAA-MM-DD (opcional).', ejemplo: '2026-12-01' },
      { nombre: 'hasta', queSeAnota: 'Vencimiento hasta este día, AAAA-MM-DD (opcional).', ejemplo: '2026-12-31' },
      { nombre: 'buscar', queSeAnota: 'Palabras del código, del concepto o del proveedor (opcional).', ejemplo: 'papelera' },
      { nombre: 'limite', queSeAnota: 'Cuántos por página, hasta 100 (por defecto 25).', ejemplo: '25' },
    ],
    ejemploTecleado: 'ver los pagos pendientes de aprobar',
    ejemploHablado: 'qué pagos a proveedores faltan aprobar',
    erroresComunes: ['El cursor de la página no es válido: vuelve a empezar desde la primera.', 'La fecha «desde» no puede ser posterior a «hasta».'],
    relacionadas: ['pago_ver', 'pago_programar', 'pagos_aprobar'],
  },
  async ejecutar(args, ctx, tx) {
    const cursor = args.cursor ? decodificarCursorPorInstante(args.cursor) : null;
    if (args.cursor && !cursor) return rechazo('argumentos_invalidos', 'El cursor no es válido.');
    const r = await listarPagos(tx, ctx, { limite: args.limite, cursor, estado: args.estado, proveedorId: args.proveedorId, desde: args.desde, hasta: args.hasta, buscar: args.buscar }, propietarioDe(ctx));
    const config = await leerConfig(tx, ctx);
    return exito({ items: r.items.map((f) => aPagoDto(f, config)), siguiente: r.siguiente });
  },
});

export const pagoVer = definirHerramienta('pago_ver', {
  modulo: MODULO,
  permiso: 'registro:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Ver un pago',
    paraQueSirve: 'Muestra un pago a proveedor con su historial: quién lo programó, aprobó, rechazó o anuló, cuándo y por qué. No muestra el número de cuenta.',
    cuandoUsarla: 'Para saber en qué punto está un pago y quién hizo cada paso.',
    campos: [{ nombre: 'id', queSeAnota: 'Identificador del pago.', ejemplo: ID_DE_PAGO_DE_EJEMPLO }],
    ejemploTecleado: 'ver el pago PAG-2026-0007',
    ejemploHablado: 'qué pasó con el pago siete',
    erroresComunes: ['El pago no existe, es de otra empresa o no lo programaste tú.'],
    relacionadas: ['pagos_listar', 'pago_editar', 'pago_anular'],
  },
  async ejecutar(args, ctx, tx) {
    const f = await verPago(tx, ctx, args.id, propietarioDe(ctx));
    if (!f) return noExistePago();
    const eventos = await eventosDePago(tx, ctx, f.id, MAXIMO_DE_EVENTOS_EN_PAGO_VER);
    return exito({ pago: aPagoDto(f, await leerConfig(tx, ctx)), eventos: eventos.map(aEventoDePagoDto) });
  },
});

export const pagosConfigVer = definirHerramienta('pagos_config_ver', {
  modulo: MODULO,
  permiso: 'registro:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Ver los límites de los pagos',
    paraQueSirve: 'Muestra, por moneda, el máximo por pago, el máximo por día y desde qué monto se pide una segunda aprobación; si está activo el modo de un solo usuario y los horarios de pago.',
    cuandoUsarla: 'Antes de programar o aprobar un pago grande, o para revisar cómo está configurada la empresa.',
    campos: [],
    ejemploTecleado: 'ver los límites de pagos',
    ejemploHablado: 'cuánto puedo pagar por día a proveedores',
    erroresComunes: ['Una empresa que aún no cambió nada ve los valores iniciales: S/ 1 000 por pago, S/ 3 000 por día y segunda aprobación desde S/ 500.'],
    relacionadas: ['pagos_config_cambiar', 'pagos_aprobar'],
  },
  async ejecutar(_args, ctx, tx) {
    return exito(aConfigDePagosDto(await leerConfig(tx, ctx)));
  },
});
