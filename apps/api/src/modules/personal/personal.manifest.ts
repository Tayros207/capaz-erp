import type { ManifiestoDeEntrada } from '@capaz/shared';

// Colaboradores, asistencia diaria y adelantos (FICHAS-OLA-3 §4), contratos de trabajo y vacaciones (0028), pagos al personal (0055,
// docs/PLAN-PAGOS-DE-PERSONAL.md): cuenta interna, sin planilla. `personal:pagos` va solo en el nivel completo y, además, sus
// herramientas exigen ser dueño o administrador (decisión del dueño). `enConstruccion` es del integrador.
export const manifiestoPersonal: ManifiestoDeEntrada = {
  codigo: 'personal',
  nombre: 'Personal',
  descripcion: 'Colaboradores, asistencia, adelantos y pagos al personal.',
  version: '0.1.0',
  dependeDe: [],
  permisos: ['personal:ver', 'personal:editar', 'personal:adelantos', 'personal:anular', 'personal:contratos', 'personal:aprobar', 'personal:pagos'],
  permisosPorNivel: {
    completo: ['personal:ver', 'personal:editar', 'personal:adelantos', 'personal:anular', 'personal:contratos', 'personal:aprobar', 'personal:pagos'],
    lectura: ['personal:ver'],
  },
  secciones: [
    { id: 'colaboradores', nombre: 'Colaboradores', ruta: '/m/personal', construida: true },
    { id: 'asistencia', nombre: 'Asistencia', ruta: '/m/personal/asistencia', construida: true },
    { id: 'pagos', nombre: 'Pagos', ruta: '/m/personal/pagos', construida: true },
    { id: 'adelantos', nombre: 'Adelantos', ruta: '/m/personal/adelantos', construida: true },
    { id: 'vacaciones', nombre: 'Vacaciones', ruta: '/m/personal/vacaciones', construida: true },
    { id: 'contratos', nombre: 'Contratos', ruta: '/m/personal/contratos', construida: true },
  ],
  familia: 'personal',
  orden: 1,
  acento: 'rosa',
  icono: 'personal',
};
