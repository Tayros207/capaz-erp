import type { OperacionDeCatalogo, ServidorDeCatalogo } from './catalogo.js';

// Notion: servidor MCP alojado por Notion, con OAuth por persona (lo que ve quien autorizó).
//
// SIN CONFIRMAR (2026-12-01). Los nombres salen de la documentación oficial
// (developers.notion.com/guides/mcp/mcp-supported-tools y sus páginas por tema; la lista completa está en
// tools-faqs.md). Los esquemas exactos solo se ven con una cuenta autorizada: por eso ninguna operación tiene
// `hashEsquema` todavía y, mientras tanto, TODAS se tratan como escritura (aprobación de una persona en pantalla).
// La clasificación de abajo es la SUGERIDA por revisión de su documentación.
//
// Para confirmar: con una cuenta de prueba, listar las operaciones, revisar cada definición y copiar su hash
// (`hashDeOperacion`) como segundo argumento de `L(…)` o `E(…)`. O que el administrador de cada empresa las revise
// en pantalla (queda fijado por empresa; sirve también si su plan de Notion trae esquemas distintos).

const L = (resumen: string, hashEsquema: string | null = null): OperacionDeCatalogo => ({ clasificacion: 'lectura', hashEsquema, resumen });
const E = (resumen: string, hashEsquema: string | null = null): OperacionDeCatalogo => ({ clasificacion: 'escritura', hashEsquema, resumen });

const BUSCAR_Y_LEER = {
  'notion-search': L('Busca páginas y bases de datos por tema o título.'),
  'notion-ai-search': L('Busca en el espacio de trabajo (conexiones de la organización).'),
  'notion-connector-search': L('Busca en las aplicaciones conectadas a Notion (por ejemplo Slack o Google Drive).'),
  // Sugerida como ESCRITURA (cada uso lo aprueba una persona) hasta probarla con una cuenta real: según su documentación abre
  // «un resultado de una fuente conectada» y no se sabe si acepta direcciones fuera de Notion. Si las acepta, tras leer una
  // página con órdenes escondidas podría llevar datos del ERP en la dirección a un tercero (auditoría del MCP, E3, 2026-12-03).
  'notion-fetch': E('Abre una página, una base de datos o un resultado de una fuente conectada.'),
  'notion-list-private-pages': L('Lista las páginas privadas de la persona.'),
  'notion-list-shared-pages': L('Lista las páginas compartidas con la persona.'),
  'notion-list-favorite-pages': L('Lista las páginas favoritas de la persona.'),
  'notion-list-recent-pages': L('Lista las páginas vistas hace poco.'),
  'notion-list-page-backlinks': L('Busca las páginas que enlazan o mencionan una página.'),
  'notion-query-meeting-notes': L('Busca notas de reuniones por título u otros datos.'),
  'notion-get-self': L('Dice qué espacio de trabajo y qué persona están conectados.'),
  'notion-get-teams': L('Lista los espacios de equipo.'),
  'notion-get-groups': L('Consulta los grupos de permisos visibles.'),
  'notion-get-users': L('Busca miembros e invitados por nombre o correo.'),
  'notion-get-tool-access': L('Dice qué operaciones y opciones puede usar esta conexión.'),
};

const TRABAJO_EN_EQUIPO = {
  'notion-get-version-changes': L('Muestra qué cambió, quién lo cambió y desde dónde.'),
  'notion-view-version': L('Muestra una página como estaba en un momento anterior.'),
  'notion-restore-version': E('Devuelve una página o base de datos a como estaba en un momento anterior.'),
  'notion-restore-pages': E('Recupera páginas de la papelera.'),
  'notion-create-comment': E('Comenta una página o un fragmento, o responde una conversación.'),
  'notion-get-comments': L('Lee comentarios, conversaciones y sugerencias pendientes de una página.'),
  'notion-update-comment': E('Edita un comentario propio.'),
  'notion-delete-comment': E('Borra un comentario propio.'),
  'notion-set-discussion-resolved': E('Marca una conversación como resuelta o la reabre.'),
  'notion-set-comment-reaction': E('Pone o quita una reacción.'),
  'notion-create-suggested-edit': E('Propone un cambio a una página para que alguien lo acepte.'),
  'notion-get-suggested-edit': L('Lee un cambio propuesto antes de decidir.'),
  'notion-resolve-suggested-edit': E('Acepta o rechaza un cambio propuesto.'),
};

const PAGINAS = {
  'notion-create-pages': E('Crea páginas (también desde plantillas de una base de datos).'),
  'notion-update-page': E('Cambia el contenido y las propiedades de una página.'),
  'notion-move-pages': E('Mueve páginas a otro lugar.'),
  'notion-duplicate-page': E('Duplica una página.'),
  'notion-delete-pages': E('Manda páginas a la papelera.'),
  'notion-get-async-task': L('Dice si terminó una creación o un cambio de página en curso.'),
};

const BASES_DE_DATOS = {
  'notion-create-database': E('Crea una base de datos con sus propiedades y una vista.'),
  'notion-update-data-source': E('Cambia los campos y el diseño de una fuente de datos.'),
  'notion-create-view': E('Agrega una vista (tabla, tablero, calendario, gráfico).'),
  'notion-update-view': E('Cambia cómo se muestra una vista.'),
  'notion-query-data-sources': L('Lee una vista guardada o busca entradas que respondan una pregunta.'),
  'notion-query-multiple-data-sources': L('Combina resultados de varias fuentes de datos para comparar o sumar.'),
  'notion-delete-databases': E('Manda una base de datos y sus entradas a la papelera.'),
};

const ARCHIVOS = {
  'notion-create-file-upload': E('Sube un archivo para usarlo en Notion.'),
  'notion-create-attachment': E('Guarda un texto, un archivo de una dirección pública o una subida como adjunto.'),
  'notion-download-attachment': L('Lee el texto de un adjunto creado por esta conexión.'),
  'notion-get-file-download-urls': L('Da enlaces temporales para descargar los archivos de una página.'),
  'notion-create-folder': E('Crea una carpeta vacía dentro de una página.'),
  'notion-update-folder': E('Agrega o quita archivos de una carpeta y crea subcarpetas.'),
};

const HABILIDADES_Y_AGENTES = {
  'notion-convert-page-to-skill': E('Convierte una página de instrucciones en una habilidad.'),
  'notion-download-skill': L('Exporta una habilidad con sus archivos.'),
  'notion-upload-skill': E('Importa una habilidad a una base de datos de habilidades.'),
  'notion-get-enabled-skills': L('Muestra qué habilidades están activas.'),
  'notion-update-enabled-skills': E('Activa o desactiva habilidades.'),
  'notion-memory-search': L('Busca en los recuerdos privados guardados.'),
  'notion-search-agents': L('Busca un agente personalizado compartido con la persona.'),
  'notion-query-sessions': L('Recorre las sesiones de agentes existentes.'),
  'notion-search-sessions': L('Busca en las sesiones de agentes existentes.'),
  'notion-spawn-session': E('Le encarga una tarea a un agente personalizado.'),
  'notion-send-message-to-session': E('Manda un mensaje de seguimiento a una sesión.'),
  'notion-get-session-status': L('Consulta el avance de una sesión.'),
  'notion-wait-session': L('Espera la respuesta de una sesión.'),
  'notion-stop-session': E('Detiene una sesión.'),
  'notion-list-session-events': L('Lista los sucesos de una sesión.'),
  'notion-read-session-event': L('Lee un suceso de una sesión.'),
};

const CALENDARIO = {
  'notion-calendar-list-calendars': L('Lista los calendarios por cuenta conectada.'),
  'notion-calendar-list-events': L('Lee los eventos de los calendarios conectados en un periodo.'),
  'notion-calendar-list-coworkers-events': L('Lee eventos de compañeros de la organización.'),
  'notion-calendar-list-calendar-resources': L('Busca salas y otros recursos para un horario.'),
  'notion-calendar-list-contacts': L('Busca contactos por nombre o correo.'),
  'notion-calendar-create-events': E('Crea eventos en calendarios editables.'),
  'notion-calendar-update-events': E('Cambia un evento existente.'),
  'notion-calendar-cancel-events': E('Cancela un evento.'),
};

export const NOTION: ServidorDeCatalogo = {
  codigo: 'notion',
  nombre: 'Notion',
  url: 'https://mcp.notion.com/mcp',
  // Según la guía para clientes MCP de Notion (sin confirmar con una cuenta real).
  emisor: 'https://mcp.notion.com',
  // Sin confirmar: emisor, metadatos y recurso están en este host según la guía; los endpoints de token y registro
  // salen del documento de metadatos y la guía no los nombra. Si viven en otro host, agregarlo aquí tras revisarlo.
  hostsPermitidos: ['mcp.notion.com'],
  version: 'auto',
  operacionesNuevas: 'escritura',
  fuente: 'https://developers.notion.com/guides/mcp/mcp-supported-tools',
  revisadoEn: '2026-12-01',
  confirmado: false,
  operaciones: { ...BUSCAR_Y_LEER, ...TRABAJO_EN_EQUIPO, ...PAGINAS, ...BASES_DE_DATOS, ...ARCHIVOS, ...HABILIDADES_Y_AGENTES, ...CALENDARIO },
};
