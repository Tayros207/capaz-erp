import { contratosDeMcp, type ManifiestoDeConector } from '@capaz/shared';
import { z } from 'zod';

/**
 * El conector `mcp`: la conexión de la empresa es su interruptor (`conexion_desactivar` apaga todo lo que sale a un
 * servicio externo). Sin credenciales de empresa: las cuentas son de cada persona.
 */
export const conectorMcp: ManifiestoDeConector = {
  codigo: 'mcp',
  nombre: 'Notion y otros servicios',
  descripcion: 'Cada persona consulta y escribe en sus propias cuentas de otros servicios. Desactivar esta conexión lo apaga para toda la empresa.',
  version: '1.0.0',
  capacidades: ['consultar_externo', 'escribir_externo'],
  autenticacion: 'ninguna',
  configuracion: z.strictObject({}),
  credenciales: z.strictObject({}),
  herramientas: Object.keys(contratosDeMcp),
  escucha: ['miembro.quitado'],
  emite: [],
};
