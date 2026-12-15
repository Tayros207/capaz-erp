/** Clave raíz de todas las consultas de pedidos (para invalidar tras escribir). */
export const CLAVE_PEDIDOS = ['ordenes', 'pedidos'] as const;
/** Los pedidos que muestra el tablero de producción (abiertos y entregados recientes): cuelga de `CLAVE_PEDIDOS`, así que toda escritura de pedidos la refresca. */
export const CLAVE_PRODUCCION = [...CLAVE_PEDIDOS, 'produccion'] as const;
/** Las etapas de producción de la empresa. */
export const CLAVE_ETAPAS = ['ordenes', 'etapas'] as const;
