import type { EventoDelAgente, FuenteExterna, ModoDeEscritura, MotivoDeErrorDelAgente, PantallaDelAgente, Respuesta, UsoDelTurno } from '@capaz/shared';
import type { ContextoDeHerramienta, HerramientaRegistrada } from '../herramientas/tipos.js';
import type { ModeloDeChat, MensajeDeModelo } from './modelo-de-chat.js';
import type { ListaDeAnotaciones } from './repositorio.js';

// Los tipos del bucle del turno. Todo lo que toca el mundo (modelo, ejecutor, base, reloj) entra por `DependenciasDelBucle`:
// así el bucle se prueba entero con un modelo de guion y un ejecutor falso, sin red ni base de datos.

export type RegistroDelBucle = {
  todas(): readonly HerramientaRegistrada[];
  obtener(nombre: string): HerramientaRegistrada | undefined;
};

export type PoliticaDeEjecucion = 'directo' | 'dinero' | 'confirmada';
export type OpcionesDeEjecucionDelBucle = {
  ctx: ContextoDeHerramienta;
  claveDeIdempotencia: string;
  ronda: number;
  indice: number;
  politica: PoliticaDeEjecucion;
  /** Solo la confirmación propia de una acción crítica: el token lo guarda el bucle, el modelo nunca lo ve. */
  confirmacion?: string;
};
export type EjecutorDelBucle = (nombre: string, args: unknown, opciones: OpcionesDeEjecucionDelBucle) => Promise<Respuesta<unknown>>;

/**
 * Propone un borrador en lugar de ejecutar (fase 3). Sin esta dependencia, lo que sería un borrador se rechaza. Con la conversación
 * frenada (`trasContenidoExterno`), el borrador queda marcado como «propuesto después de leer contenido de fuera».
 */
export type ProponerDelBucle = (nombre: string, args: unknown, ctx: ContextoDeHerramienta, opciones?: { trasContenidoExterno?: boolean }) => Promise<Respuesta<unknown>>;

/** Una fila de la huella del asistente que NO nace de una ejecución con éxito (esa la escribe el ejecutor en su transacción). */
export type FilaDeHuella = {
  ronda: number;
  indice: number;
  herramienta: string;
  politica: 'directo' | 'confirmada' | 'propuesta';
  resultado: 'rechazada' | 'pendiente_confirmacion' | 'propuesta';
  codigo: string | null;
  hashArgs: string;
  args: unknown;
  resumenConfirmado: string | null;
};

export type HuellaDelBucle = {
  aparte: (fila: FilaDeHuella) => Promise<void>;
  /** ¿La misma persona hizo esta misma operación (misma clave de negocio) con éxito hace pocos minutos? */
  hayIdentica: (herramienta: string, args: unknown) => Promise<boolean>;
  /** Céntimos que el asistente ya movió en las últimas 24 horas por esta persona. */
  acumuladoDelDia: () => Promise<number>;
  /** ¿Hay en la Bandeja una propuesta del sistema (no del asistente) parecida: misma herramienta y mismo cliente u origen? */
  hayPropuestaDelSistema: (herramienta: string, args: unknown) => Promise<boolean>;
};

/** Los límites de dinero de ESTA empresa en ESTE turno. */
export type LimitesDeDinero = { dineroDirecto: boolean; topePorOperacionCentimos: number; hoy: string };

/** Internet para el asistente (ver `consulta-web.ts`). Sin esta dependencia no se ofrece. */
export type WebDelBucle = {
  buscar: (consulta: string) => Promise<import('./consulta-web.js').ResultadoWeb>;
  leer: (url: string, pregunta: string | null) => Promise<import('./consulta-web.js').ResultadoWeb>;
};

/** Lo que el freno por contenido externo (`freno-externo.ts`) necesita de fuera del bucle. Sin esta dependencia rige lo más estricto. */
export type FrenoDelBucle = {
  /** ¿El servidor MCP es del catálogo revisado? Se pregunta a la base (la columna `catalogo` no cambia). Si falla o no existe: `false`. */
  deCatalogo: (servidorId: string) => Promise<boolean>;
  /** Lo que traen `web_buscar` y `web_leer_pagina` cuenta como contenido de fuera (`AGENTE_FRENO_INTERNET`, encendido por defecto). */
  internetEsExterno: boolean;
};

export type DependenciasDelBucle = {
  modelo: ModeloDeChat;
  ejecutar: EjecutorDelBucle;
  registro: RegistroDelBucle;
  proponer?: ProponerDelBucle;
  huella?: HuellaDelBucle;
  web?: WebDelBucle;
  freno?: FrenoDelBucle;
  limitesDeDinero?: LimitesDeDinero;
  emitir: (evento: EventoDelAgente) => void;
  /** Guarda en cuanto ocurre una acción, un borrador o una herramienta (así un turno cortado deja rastro). */
  anotar: (clave: ListaDeAnotaciones, elemento: unknown) => Promise<void>;
  /**
   * ¿Se puede dar otra ronda? Se pregunta antes de cada ronda desde la segunda, con lo que ya costó ESTE turno: ese gasto todavía
   * no está en el uso guardado, y un turno no debe poder pasarse del tope mensual por no mirarse durante su ejecución.
   */
  permitirRonda: (costoDelTurnoMicrousd: number) => Promise<boolean>;
  /** Milisegundos; se inyecta para medir la duración y para probar. */
  reloj: () => number;
};

/** Cómo se llama cada área para la persona: su nombre en el menú («Dinero») y su familia («Finanzas»). Sale de los manifiestos, no se escribe a mano. */
export type DatosDeArea = {
  nombre: string;
  familia: string | null;
  /** Qué es el área y qué pantallas tiene, tal como lo declara su manifiesto: un módulo nuevo llega al asistente sin escribir nada más. */
  descripcion?: string;
  pantallas?: readonly string[];
};
export type NombresDeArea = Readonly<Record<string, DatosDeArea>>;

export type EntradaDelBucle = {
  turnoId: string;
  /**
   * La conversación de este turno. Con ella frenada, sus propios borradores y fragmentos no se vuelven a contar como contenido de
   * fuera (ya está contado: su marca se leyó al empezar). Sin ella, rige lo más estricto.
   */
  conversacionId?: string;
  /** Con `canal` ya en `'agente'`: el bucle nunca lo cambia ni lo recibe del modelo. */
  ctx: ContextoDeHerramienta;
  modelo: string;
  modo: ModoDeEscritura;
  pantalla: PantallaDelAgente | null;
  origen: 'texto' | 'voz';
  prompt: { fijo: string; variable: string };
  /** Para que `software_mapa` entienda «dinero» o «finanzas» como el área «registro». Sin esto solo vale el código. */
  nombresDeArea?: NombresDeArea;
  /** Mensajes anteriores de la conversación, solo texto. */
  historial: readonly { role: 'user' | 'assistant'; content: string }[];
  /**
   * Lo de fuera que ya leyó esta conversación en turnos anteriores (o en un intento anterior de este mismo turno), leído de TODOS sus
   * mensajes y no del historial recortado. Con algo aquí, el turno empieza frenado.
   */
  contenidoExternoPrevio?: readonly FuenteExterna[];
  mensaje: string;
  maxRondas: number;
  /** Se aborta al pasar el tiempo máximo del turno. */
  senal: AbortSignal;
  sesion: string;
};

export type CorteDelTurno = 'rondas' | 'tiempo' | 'tope' | 'error';

export type IntentoDeHerramienta = { nombre: string; ok: boolean; codigo: string | null; claves: string[] };

export type ResultadoDeTurno = {
  texto: string;
  estado: 'completo' | 'interrumpido' | 'error';
  corte: CorteDelTurno | null;
  /** Solo si `estado` es `error` o `interrumpido`. */
  motivo: MotivoDeErrorDelAgente | null;
  mensajeDeError: string | null;
  uso: UsoDelTurno;
  herramientas: { nombre: string; ok: boolean }[];
  acciones: { herramienta: string; titulo: string; entidadTipo: string | null; entidadId: string | null }[];
  borradores: { id: string; herramienta: string; resumen: string; critica: boolean }[];
  /** Cada llamada a una herramienta de negocio, en orden: de aquí salen las lecciones («falló y se corrigió»). Sin valores, solo nombres de campos. */
  intentos: IntentoDeHerramienta[];
  /** Todo lo de fuera que leyó la conversación hasta el final de este turno (lo previo y lo nuevo). Vacío: no está frenada. */
  contenidoExterno: FuenteExterna[];
};

/** Lo que se va acumulando durante el turno. */
export type EstadoDelTurno = {
  texto: string;
  corte: CorteDelTurno | null;
  uso: { entrada: number; salida: number; cache: number; costoMicrousd: number; rondas: number };
  herramientas: ResultadoDeTurno['herramientas'];
  acciones: ResultadoDeTurno['acciones'];
  borradores: ResultadoDeTurno['borradores'];
  intentos: IntentoDeHerramienta[];
  /** Fallos de argumentos seguidos por herramienta (ver `ayuda-para-corregir.ts`). */
  fallosDeArgumentos: Map<string, number>;
  /** Frenos del turno: cuántas escrituras y cuántas de dinero se hicieron, y cuáles ya se vieron (nombre + argumentos). */
  escrituras: number;
  escriturasDeDinero: number;
  vistas: Set<string>;
  /** Confirmaciones propias pendientes: llave (herramienta + argumentos) → token y ronda en que se pidió. */
  confirmaciones: Map<string, { token: string; ronda: number }>;
  /**
   * Direcciones que ya vio la conversación (las escribió la persona o salieron de una búsqueda de este turno): solo esas se pueden leer.
   * Clave (`claveDeDireccion`) → la dirección tal como se vio, que es la que se lee (nunca la variante que mande el modelo).
   */
  direccionesVistas: Map<string, string>;
  /**
   * FRENO por contenido externo: lo de fuera que leyó la conversación. Con algo aquí, todo lo que cambia algo queda como borrador y se
   * cierran internet, la memoria y los demás servidores. Se llena ANTES de entregarle al modelo lo que trajo la herramienta.
   */
  contenidoExterno: FuenteExterna[];
  /** Las fuentes (`claveDeFuente`) que ya están guardadas en la base: heredadas o anotadas en este turno. Lo que falte se guarda antes de entregar. */
  fuentesGuardadas: Set<string>;
};

export type ContextoDeLlamada = {
  dep: DependenciasDelBucle;
  entrada: EntradaDelBucle;
  estado: EstadoDelTurno;
  ronda: number;
  indice: number;
};

export type MensajesDelBucle = MensajeDeModelo[];
