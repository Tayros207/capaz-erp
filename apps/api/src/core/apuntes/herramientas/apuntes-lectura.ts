import { exito, rechazo } from '@capaz/shared';
import { hoyDeLaEmpresa } from '../../empresas/hoy.js';
import { definirHerramienta } from '../../herramientas/tipos.js';
import { historialDe, listarApuntes, verApunte } from '../repositories/apuntes.repository.js';
import { ID_DE_EJEMPLO, MODULO, NO_EXISTE } from './apuntes-comunes.js';
import { aApunteDto, aEventoDto } from './apuntes-mapeo.js';

export const apuntesListar = definirHerramienta('apuntes_listar', {
  modulo: MODULO,
  permiso: 'agenda:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Ver los apuntes',
    paraQueSirve: 'Lista los apuntes de la empresa (lo que alguien anotó para un día), por día y por su lugar en el día, con los sin fecha al final. Se puede pedir un rango de días, lo atrasado, solo los sin fecha, solo los míos, una etiqueta o parte del texto. Sin filtros trae los pendientes.',
    cuandoUsarla: 'Cuando quieres saber qué hay anotado para hoy, para la semana o sin fecha.',
    campos: [
      { nombre: 'desde', queSeAnota: 'Primer día (opcional).', ejemplo: '2026-03-09' },
      { nombre: 'hasta', queSeAnota: 'Último día (opcional).', ejemplo: '2026-03-14' },
      { nombre: 'incluirAtrasados', queSeAnota: 'true para sumar los pendientes de días anteriores a hoy.', ejemplo: 'true' },
      { nombre: 'sinFecha', queSeAnota: 'true para ver solo los que no tienen fecha.', ejemplo: 'false' },
      { nombre: 'hechos', queSeAnota: 'no (por defecto), si o todos.', ejemplo: 'no' },
      { nombre: 'misCosas', queSeAnota: 'true para ver solo los que tengo a mi cargo.', ejemplo: 'true' },
      { nombre: 'etiqueta', queSeAnota: 'Solo los de esa etiqueta (opcional).', ejemplo: 'compras' },
      { nombre: 'texto', queSeAnota: 'Parte del título, del detalle o de la etiqueta (opcional).', ejemplo: 'cartulina' },
    ],
    ejemploTecleado: 'qué tengo anotado para esta semana',
    ejemploHablado: 'qué hay pendiente para hoy',
    erroresComunes: ['El cursor de la página no es válido: vuelve a empezar desde la primera.', 'Sin fecha no se combina con un rango de días.'],
    relacionadas: ['apunte_crear', 'apuntes_pasar_a_manana'],
  },
  async ejecutar(args, ctx, tx) {
    const hoy = (await hoyDeLaEmpresa(tx)).dia;
    const r = await listarApuntes(tx, ctx, {
      limite: args.limite,
      cursor: args.cursor,
      desde: args.desde,
      hasta: args.hasta,
      incluirAtrasados: args.incluirAtrasados,
      sinFecha: args.sinFecha,
      hechos: args.hechos,
      responsableId: args.misCosas ? ctx.usuarioId : args.responsableId,
      etiqueta: args.etiqueta,
      texto: args.texto,
      hoy,
    });
    if (r === 'cursor_invalido') return rechazo('argumentos_invalidos', 'El cursor no es válido.');
    return exito({ items: r.items.map((a) => aApunteDto(a, hoy)), siguiente: r.siguiente, hoy });
  },
});

export const apunteHistorial = definirHerramienta('apunte_historial', {
  modulo: MODULO,
  permiso: 'agenda:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Ver qué le pasó a un apunte',
    paraQueSirve: 'Muestra el historial de un apunte: cuándo se creó, editó, movió de día, se hizo, se reabrió o se archivó, y quién lo hizo.',
    cuandoUsarla: 'Cuando quieres saber quién cambió un apunte o por qué cambió de día.',
    campos: [{ nombre: 'id', queSeAnota: 'Identificador del apunte.', ejemplo: ID_DE_EJEMPLO }],
    ejemploTecleado: 'qué le pasó al apunte de comprar cartulina',
    ejemploHablado: 'quién movió ese apunte',
    erroresComunes: ['El apunte no existe o es de otra empresa.'],
    relacionadas: ['apuntes_listar'],
  },
  async ejecutar(args, ctx, tx) {
    if (!(await verApunte(tx, ctx, args.id))) return rechazo('no_encontrado', NO_EXISTE);
    return exito({ items: (await historialDe(tx, ctx, args.id)).map(aEventoDto) });
  },
});
