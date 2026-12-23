// Para qué sirve cada pantalla y qué se hace en ella, en palabras de todos los días. Solo las pantallas de entrada de cada
// área (ruta exacta): las fichas y formularios ya se explican solos.

export const AYUDA_DE_PANTALLA: Record<string, string> = {
  '/mostrador': 'Toca los productos, elige cómo paga y cobra. Si se lo lleva sin pagar todo, elige «Fiado»: queda anotado en «Por cobrar». El ticket no es una boleta.',
  '/agenda': 'Tu día: lo atrasado, lo de hoy y lo que anotaste. Escribe un apunte y pulsa Enter; márcalo hecho con un toque. «Semana» y «Mes» te muestran más días.',
  '/m/ordenes/etapas': 'Las etapas son las columnas del tablero de Producción. Cada una pertenece a un estado del pedido, que no se puede cambiar después.',
  '/contador': 'Elige el mes y descarga lo que entró y salió para tu contador.',
  '/tributos': 'Cuánto te toca pagar de IGV y renta, hasta cuándo, tres escenarios, gráficos y un simulador. Son estimaciones y proyecciones: no declara ni paga nada.',
  '/m/produccion/maquinas': 'Anota tus máquinas y cada cuánto les toca mantenimiento. Cuando toque, sale en «Mi día».',
  '/bandeja': 'Aquí espera lo que el sistema preparó por ti (un cobro, un gasto, una entrada de material). Ábrelo, revísalo y aprueba o descarta: nada se aplica solo.',
  '/clientes': 'Las personas y empresas a las que vendes o compras. Toca una para ver sus datos, sus pedidos y lo que te debe.',
  '/productos': 'Lo que vendes, con su precio. Al guardarlo aquí, aparece solo al hacer un pedido o una cotización.',
  '/precios': 'Para no cobrar distinto sin querer: busca un cliente y un producto y mira cuánto le cobraste la última vez.',
  '/m/ordenes': 'Cada trabajo que te encargan. Crea el pedido, márcalo cuando esté listo y cuando lo entregues.',
  '/m/ordenes/tablero': 'Cada columna es una etapa. Arrastra un trabajo a la siguiente cuando avance; lo más urgente está arriba.',
  '/m/ordenes/entregas': 'Qué hay que entregar y cuándo.',
  '/m/cotizador': 'Calcula cuánto cobrar: elige el producto y la cantidad, y guarda o envía la cotización al cliente.',
  '/m/cotizador/cotizaciones': 'Las cotizaciones que ya hiciste. Si el cliente acepta, ábrela para convertirla en pedido.',
  '/m/crm': 'Quien preguntó y todavía no dijo que sí. Anótalo, apunta cuándo le vuelves a hablar y arrástralo a «Ganada» o «Perdida» al terminar.',
  '/m/registro/movimientos': 'Todo el dinero que entra y sale. Usa «Nuevo ingreso» cuando te paguen y «Nuevo egreso» cuando pagues.',
  '/m/registro/por-cobrar': 'Quién te debe y cuánto. Cuando te paguen, pulsa «Cobrar» en su fila.',
  '/m/registro/por-pagar': 'Lo que debes y cuándo vence. Cuando pagues, pulsa «Pagar» en su fila.',
  '/m/registro/caja': 'Cuánto entró y salió en el día, para cuadrar la caja antes de cerrar.',
  '/m/compras': 'Lo que pides a tus proveedores. Marca «recibido» cuando llegue la mercadería.',
  '/m/insumos': 'Cuánto material te queda. Te avisa lo que está por acabarse.',
  '/m/produccion': 'Las órdenes de trabajo del taller: qué se está haciendo y qué sigue.',
  '/m/personal': 'Tu equipo: asistencia, adelantos y vacaciones.',
  '/m/reportes': 'Cómo va el negocio: cuánto entró y salió, en qué se gastó, quién te debe y cómo van los pedidos.',
  '/m/mcp': 'Aquí se conecta Notion u otro servicio para pedirle cosas al asistente, por ejemplo «busca en Notion cómo se calibra la plotter».',
};

export const ayudaDe = (ruta: string): string | null => AYUDA_DE_PANTALLA[ruta.replace(/(.)\/+$/, '$1')] ?? null;
