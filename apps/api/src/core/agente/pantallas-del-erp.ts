// Pantallas que juntan varias cosas y no son un módulo ni una herramienta: el asistente tiene que saber que existen para mandar a la
// persona allí. Cada una aparece solo si la persona puede entrar a lo que la pantalla usa (las mismas condiciones que el menú de la web).
// Cuando el asistente puede hacer lo mismo con herramientas, el texto lo dice con «tú puedes» y nombra cuáles: así no manda a la persona
// a una pantalla por lo que él mismo puede hacer. Lo que NO puede (el enlace de seguimiento, el archivo del contador) lo dice igual.

export type AccesoAModulo = { codigo: string; puedeEscribir: boolean };

const PANTALLAS: readonly { si: (acceso: ReadonlyMap<string, AccesoAModulo>) => boolean; texto: string }[] = [
  {
    si: (a) => a.get('registro')?.puedeEscribir === true,
    texto: 'Mostrador (menú Ventas): venta al momento. Se tocan los productos, se elige cómo paga y se cobra; da el vuelto e imprime un ticket que NO es boleta. Con «Fiado» queda una deuda en «Por cobrar» y puede dejar algo a cuenta. Tú puedes hacer la misma venta: busca los productos con «productos_buscar», suma con «venta_calcular» (nunca a mano; también da el vuelto) y cobra con «movimiento_registrar» (ingreso, descripcion «Venta de mostrador», las mismas líneas y como monto el total de «venta_calcular»). Fiado: «deuda_crear», o «deuda_crear_con_adelanto» si deja algo a cuenta. El ticket lo imprime la pantalla, no tú.',
  },
  {
    si: (a) => a.get('ordenes')?.puedeEscribir === true,
    texto: 'Seguimiento para el cliente (en la ficha de un pedido confirmado): un enlace donde el cliente ve en qué va su pedido, sin precios. Tú puedes ver los enlaces de un pedido con «pedido_enlaces_listar» (cuántas veces se abrió) y desactivar uno con «pedido_enlace_revocar». Crearlo lo hace la persona con el botón de esa ficha: el enlace se muestra una sola vez y no debe pasar por el chat.',
  },
  {
    si: (a) => a.has('produccion'),
    texto: 'Máquinas (menú Producción): se anotan las máquinas, cada cuánto les toca mantenimiento, si alguna está parada y lo que se les hizo. Lo que toca sale en «Mi día».',
  },
  {
    si: (a) => ['ordenes', 'registro', 'crm'].some((c) => a.has(c)),
    texto: 'Agenda (menú principal): el mes en un calendario con las entregas, los cobros, los pagos y las llamadas pendientes. Se toca un día para ver su lista. Tú puedes armarla con lecturas del sistema (nunca de memoria), en las áreas a las que la persona entra: entregas con «pedidos_listar» (estado abiertos, entregaDesde y entregaHasta), cobros y pagos con «deudas_listar» (por_cobrar o por_pagar, abiertas; su día es el vencimiento) y llamadas con «actividades_listar» (pendientes). Di qué áreas no pudiste leer.',
  },
  {
    si: (a) => a.has('registro'),
    texto: 'Comprobantes (menú Finanzas): se anotan las facturas y boletas de compra y de venta de un mes, con su serie, número e importes copiados del comprobante real (Capaz no emite nada: ya existe en el facturador o en SUNAT). Tiene las pestañas Compras y Ventas, avisa de los pedidos sin comprobante y de las filas repetidas, y una compra que llegó tarde se declara en el mes que se elija. Puedes leerlos con «comprobantes_listar», y anotar o anular uno solo queda como borrador que aprueba la persona. Cómo declara la empresa (régimen, IGV, pago a cuenta de renta) se cambia en Ajustes › Comprobantes y solo lo cambia una persona: tú lo lees con «politica_fiscal_ver».',
  },
  {
    si: (a) => a.has('registro'),
    texto: 'Para tu contador (menú Finanzas): se elige el mes y se descarga en una hoja de cálculo lo que entró y salió. Incluye la declaración del mes (borrador), con el IGV y el pago a cuenta de renta calculados con los comprobantes anotados. El archivo lo descarga la persona en esa pantalla, pero tú puedes leer lo que lleva (movimientos, deudas, comprobantes y la política fiscal) para responderle. El IGV y la renta del mes no los calcules por tu cuenta: léelos con «tributos_estimar».',
  },
  {
    si: (a) => a.has('registro'),
    texto: 'Tributos del mes (menú Finanzas): cuánto va de IGV y de renta, hasta cuándo se declara, qué falta anotar, tres escenarios, gráficos, un simulador y cuánto se lleva del tope del régimen. Para «cuánto me toca pagar» o una proyección lee «tributos_analizar»; para «si vendo o compro tanto», «tributos_simular»; solo lo anotado de un mes, «tributos_estimar»; el año contra los topes, «tributos_acumulado»; las boletas de compra, «boletas_de_compra_resumen». Di siempre que es una estimación y repite su sello. Un escenario con rótulo «Proyección» no es lo que se declara: dilo, con su base y su confianza, y no lo mezcles con «Con lo anotado». Si el estado es «incompleto» no hay cifra: di qué falta y no la deduzcas ni la sumes por tu cuenta. Si algo sale «por confirmar con tu contador», dilo. Nada de esto declara ni paga a SUNAT.',
  },
];

export function pantallasPara(modulos: readonly AccesoAModulo[]): string[] {
  const acceso = new Map(modulos.map((m) => [m.codigo, m]));
  return PANTALLAS.filter((p) => p.si(acceso)).map((p) => p.texto);
}
