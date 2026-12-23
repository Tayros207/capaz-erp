// Qué herramientas solo consultan. La web lo usa para no decir «Guardado» cuando únicamente se miró una pantalla.
// `apps/api/.../lectura.int.spec.ts` compara esta lista con la criticidad real de cada herramienta registrada.

const TERMINACIONES = new Set(['listar', 'ver', 'resumen', 'pendientes', 'buscar', 'anteriores', 'consultar', 'csv', 'previsualizar', 'metricas', 'similares', 'antiguedad', 'kardex', 'panel', 'saldo']);

/** Consultas cuyo nombre no dice que lo son (o cuya terminación también usa alguna escritura). */
const SUELTAS = new Set([
  'caja_del_dia',
  'compras_costos_por_articulo',
  'cuadro_calcular',
  'cuadro_generar_referencias',
  'empresa_ver_configuracion',
  'apunte_historial',
  'guia_preparar',
  'lista_precio_historial',
  'pagos_historial',
  'pagos_personal_periodo',
  'registro_cobertura_del_mes',
  'semana_revisar',
  'tributos_acumulado',
  'tributos_analizar',
  'tributos_estimar',
  'tributos_simular',
  'venta_calcular',
]);

export const esDeLectura = (herramienta: string): boolean => SUELTAS.has(herramienta) || TERMINACIONES.has(herramienta.slice(herramienta.lastIndexOf('_') + 1));
