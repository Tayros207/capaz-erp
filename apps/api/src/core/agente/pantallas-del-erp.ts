// Pantallas que juntan varias cosas y no son un módulo ni una herramienta: el asistente tiene que saber que existen para mandar a la
// persona allí. Cada una aparece solo si la persona puede entrar a lo que la pantalla usa (las mismas condiciones que el menú de la web).

export type AccesoAModulo = { codigo: string; puedeEscribir: boolean };

const PANTALLAS: readonly { si: (acceso: ReadonlyMap<string, AccesoAModulo>) => boolean; texto: string }[] = [
  {
    si: (a) => a.get('registro')?.puedeEscribir === true,
    texto: 'Mostrador (menú Ventas): venta al momento. Se tocan los productos, se elige cómo paga y se cobra; da el vuelto e imprime un ticket que NO es boleta. Con «Fiado» queda una deuda en «Por cobrar» y puede dejar algo a cuenta.',
  },
  {
    si: (a) => a.get('ordenes')?.puedeEscribir === true,
    texto: 'Seguimiento para el cliente (en la ficha de un pedido confirmado): crea un enlace donde el cliente ve en qué va su pedido, sin precios. Tú no puedes crearlo: dile que lo haga allí.',
  },
  {
    si: (a) => a.has('produccion'),
    texto: 'Máquinas (menú Producción): se anotan las máquinas, cada cuánto les toca mantenimiento, si alguna está parada y lo que se les hizo. Lo que toca sale en «Mi día».',
  },
  {
    si: (a) => ['ordenes', 'registro', 'crm'].some((c) => a.has(c)),
    texto: 'Agenda (menú principal): el mes en un calendario con las entregas, los cobros, los pagos y las llamadas pendientes. Se toca un día para ver su lista.',
  },
  {
    si: (a) => a.has('registro'),
    texto: 'Para tu contador (menú Finanzas): se elige el mes y se descarga en una hoja de cálculo lo que entró y salió.',
  },
];

export function pantallasPara(modulos: readonly AccesoAModulo[]): string[] {
  const acceso = new Map(modulos.map((m) => [m.codigo, m]));
  return PANTALLAS.filter((p) => p.si(acceso)).map((p) => p.texto);
}
