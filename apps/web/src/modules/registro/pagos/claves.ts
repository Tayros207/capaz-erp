import { CLAVE_REGISTRO } from '../claves.ts';

/** Raíz de las consultas de pagos: cuelga de la de Dinero, así que cualquier acción del módulo (pagar una deuda, anular un abono) las refresca. */
export const CLAVE_PAGOS = [...CLAVE_REGISTRO, 'pagos'] as const;
export const CLAVE_CONFIG_DE_PAGOS = [...CLAVE_PAGOS, 'config'] as const;
