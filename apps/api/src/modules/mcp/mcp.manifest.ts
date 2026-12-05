import type { ManifiestoDeEntrada } from '@capaz/shared';

// Capaz como CLIENTE de servidores MCP remotos (Notion y otros). Apagado por defecto: ninguna empresa lo recibe sola.
// `mcp:administrar` (servidores y revisión de operaciones) exige además ser propietario o administrador: un miembro con
// nivel «completo», necesario para conectar su cuenta y proponer cambios, recibe el permiso pero no administra.
export const manifiestoMcp: ManifiestoDeEntrada = {
  codigo: 'mcp',
  nombre: 'Notion y otros servicios',
  descripcion: 'Conecta tu cuenta de Notion y de otros servicios para consultarlos desde Capaz. Todo cambio allá lo aprueba una persona.',
  version: '0.1.0',
  dependeDe: [],
  permisos: ['mcp:usar', 'mcp:administrar'],
  permisosPorNivel: {
    completo: ['mcp:usar', 'mcp:administrar'],
    lectura: ['mcp:usar'],
  },
  secciones: [
    { id: 'conexiones', nombre: 'Mis conexiones', ruta: '/m/mcp', construida: true },
    { id: 'administrar', nombre: 'Administrar', ruta: '/m/mcp/administrar', construida: true },
  ],
  familia: 'conexiones',
  orden: 2,
  acento: 'gris',
  icono: 'mcp',
};
