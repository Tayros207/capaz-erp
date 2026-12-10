// Clave de consulta de la declaración del mes: la usan el panel y quien necesita refrescarla.
export const claveDeDeclaracion = (mes: string) => ['registro', 'contador', 'declaracion', mes] as const;
