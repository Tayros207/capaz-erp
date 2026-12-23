// Las pantallas que no son de ningún módulo: el asistente las ve con «software_mapa» del área «core», así no paga su texto en cada
// mensaje. Los módulos no van aquí: sus pantallas salen de su manifiesto. `cobertura-del-erp.spec.ts` falla si el menú gana una
// pantalla fija que no está aquí ni en `pantallas-del-erp.ts`.

export type PantallaDelNucleo = {
  ruta: string;
  nombre: string;
  paraQue: string;
  /** El mismo permiso con que el menú la ofrece; nulo: la ve cualquiera. */
  permiso: string | null;
};

export const PANTALLAS_DEL_NUCLEO: readonly PantallaDelNucleo[] = [
  { ruta: '/inicio', nombre: 'Inicio', paraQue: 'resumen de la empresa', permiso: null },
  { ruta: '/bandeja', nombre: 'Bandeja', paraQue: 'los borradores y propuestas que esperan que una persona los apruebe', permiso: null },
  { ruta: '/clientes', nombre: 'Clientes', paraQue: 'clientes y sus contactos', permiso: null },
  { ruta: '/productos', nombre: 'Productos', paraQue: 'lo que se vende', permiso: null },
  { ruta: '/precios', nombre: 'Precios', paraQue: 'cuánto se le cobró a un cliente la última vez', permiso: null },
  { ruta: '/ajustes/empresa', nombre: 'Ajustes › Empresa', paraQue: 'datos de la empresa y zona horaria', permiso: null },
  { ruta: '/ajustes/usuarios', nombre: 'Ajustes › Usuarios', paraQue: 'personas y a qué puede entrar cada una', permiso: 'miembros:ver' },
  { ruta: '/ajustes/sucursales', nombre: 'Ajustes › Sucursales', paraQue: 'locales de la empresa', permiso: null },
  { ruta: '/ajustes/conecta', nombre: 'Ajustes › Conecta', paraQue: 'conexiones con otros sistemas', permiso: null },
  { ruta: '/ajustes/automatizaciones', nombre: 'Ajustes › Automatizaciones', paraQue: 'reglas que trabajan solas', permiso: null },
  { ruta: '/ajustes/historial', nombre: 'Ajustes › Historial', paraQue: 'quién hizo qué y cuándo', permiso: null },
];
