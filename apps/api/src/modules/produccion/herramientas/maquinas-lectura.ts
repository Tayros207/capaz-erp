import { exito } from '@capaz/shared';
import { hoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { listarMaquinas } from '../repositories/maquinas.repository.js';
import { MODULO } from './comunes.js';
import { ID_DE_MAQUINA, aMaquinaDto, responderConHistorial } from './maquinas-comun.js';

export const maquinasDeTallerListar = definirHerramienta('produccion_maquinas_listar', {
  modulo: MODULO,
  permiso: 'produccion:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Ver las máquinas del taller',
    paraQueSirve: 'Lista las máquinas con cuándo les toca mantenimiento, si están atrasadas y si alguna está parada.',
    cuandoUsarla: 'Para saber qué máquina hay que atender o si alguna está fuera de servicio.',
    campos: [{ nombre: 'incluirArchivadas', queSeAnota: 'true para ver también las que ya no se usan.', ejemplo: 'false' }],
    ejemploTecleado: 'máquinas del taller',
    ejemploHablado: 'a qué máquina le toca mantenimiento',
    erroresComunes: ['Sin periodicidad anotada, una máquina no avisa cuándo le toca.'],
    relacionadas: ['produccion_maquina_ver', 'produccion_mantenimiento_anotar'],
  },
  async ejecutar(args, ctx, tx) {
    const hoy = (await hoyDeLaEmpresa(tx)).dia;
    return exito({ items: (await listarMaquinas(tx, ctx, args.incluirArchivadas)).map((f) => aMaquinaDto(f, hoy)) });
  },
});

export const maquinaDeTallerVer = definirHerramienta('produccion_maquina_ver', {
  modulo: MODULO,
  permiso: 'produccion:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Ver una máquina y su historial',
    paraQueSirve: 'Muestra la máquina con lo que se le hizo: mantenimientos y reparaciones, con fecha y costo anotado.',
    cuandoUsarla: 'Antes de llamar al técnico, o para saber cuánto se ha gastado en ella.',
    campos: [ID_DE_MAQUINA],
    ejemploTecleado: 'historial de la guillotina',
    ejemploHablado: 'qué se le hizo a la guillotina',
    erroresComunes: ['La máquina no existe o es de otra empresa.'],
    relacionadas: ['produccion_maquinas_listar', 'produccion_mantenimiento_anotar'],
  },
  async ejecutar(args, ctx, tx) {
    return responderConHistorial(tx, ctx, args.id);
  },
});
