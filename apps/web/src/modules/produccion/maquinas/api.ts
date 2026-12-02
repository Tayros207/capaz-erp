import type { EntradaDe } from '@capaz/shared';
import { llamar, llamarConfirmando } from '../../../shared/api/herramientas.ts';

export const listarMaquinas = () => llamar('produccion_maquinas_listar', {});
export const verMaquina = (id: string) => llamar('produccion_maquina_ver', { id });
export const crearMaquina = (args: EntradaDe<'produccion_maquina_crear'>) => llamar('produccion_maquina_crear', args);
export const editarMaquina = (args: EntradaDe<'produccion_maquina_editar'>) => llamar('produccion_maquina_editar', args);
export const archivarMaquina = (id: string) => llamar('produccion_maquina_archivar', { id });
export const pararMaquina = (args: EntradaDe<'produccion_maquina_parar'>) => llamar('produccion_maquina_parar', args);
export const reactivarMaquina = (id: string) => llamar('produccion_maquina_reactivar', { id });
export const anotarMantenimiento = (args: EntradaDe<'produccion_mantenimiento_anotar'>) => llamar('produccion_mantenimiento_anotar', args);
export const anularMantenimiento = (id: string) =>
  llamarConfirmando('produccion_mantenimiento_anular', { id }, { titulo: 'Anular anotación', textoConfirmar: 'Anular', peligroso: true });
