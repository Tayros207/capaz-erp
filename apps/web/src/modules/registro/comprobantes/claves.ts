import { clienteDeConsultas } from '../../../shared/api/cliente-de-consultas.ts';

// Claves de consulta de Comprobantes. Lo que se anota o se anula aquí también cambia la declaración del mes: se refrescan las dos.

export const claveDeComprobantes = (mes: string) => ['registro', 'comprobantes', mes] as const;

export const refrescarComprobantes = () =>
  Promise.all([clienteDeConsultas.invalidateQueries({ queryKey: ['registro', 'comprobantes'] }), clienteDeConsultas.invalidateQueries({ queryKey: ['registro', 'contador', 'declaracion'] }), clienteDeConsultas.invalidateQueries({ queryKey: ['registro', 'tributos'] })]);
