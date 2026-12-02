import { Client, StreamableHTTPClientTransport, type AuthProvider, type CallToolResult, type Tool } from '@modelcontextprotocol/client';
import type { ModoDeVersion } from '../domain/catalogo.js';
import { MAX_OPERACIONES, MAX_PAGINAS_DE_LISTADO, TIEMPO_POR_LLAMADA_MS } from '../domain/limites.js';
import { aErrorMcp, ErrorMcp } from './errores.js';
import { crearFetchSeguro, type PoliticaDeRed } from './fetch-seguro.js';
import { conTope } from './limite.js';
import { ValidadorAcotado, validarArgumentos } from './validador.js';

// Envoltorio del SDK oficial (`@modelcontextprotocol/client`) para hablar con un servidor MCP remoto (Streamable HTTP).
//  - Una conexión por llamada externa, con tiempo TOTAL de espera (conectar + operación; no corta un cálculo que ocupe
//    la CPU: por eso los esquemas ajenos se sanean) y sin sesiones guardadas.
//  - El cliente NO declara capacidades (ni muestreo, ni raíces, ni pedir datos a la persona) y no registra manejadores:
//    lo que el servidor inicie se rechaza. Un resultado `input_required` (2026-07-28) se rechaza como error.
//  - Los argumentos se validan contra el esquema FIJADO antes de mandar nada; la llamada usa esa definición fijada
//    (no la que el servidor publique en ese momento) para validar también la salida.
//  - Toda la red sale por `crearFetchSeguro` (https, IP validada, hosts permitidos, sin redirecciones, topes).

export const INFO_DEL_CLIENTE = { name: 'capaz-erp', version: '1.0.0' } as const;

export type ServidorParaConectar = { url: URL; hostsPermitidos: readonly string[] | null; version: ModoDeVersion };

export type OpcionesDeConexion = {
  servidor: ServidorParaConectar;
  red: Omit<PoliticaDeRed, 'hostsPermitidos' | 'tiempoMs'>;
  /** Normalmente un `ProveedorDeToken` (su refresco en curso se espera al salir). `null`: servidor sin autorización. */
  autenticacion: (AuthProvider & { esperarRefresco?(): Promise<void> }) | null;
  /** Tope total; nunca más que `TIEMPO_POR_LLAMADA_MS`. */
  tiempoMs?: number;
  senal?: AbortSignal;
};

export type ResultadoDeOperacion = { contenido: CallToolResult['content']; estructurado: unknown; esError: boolean };

export interface ConexionMcp {
  /** `moderna`: 2026-07-28 (`server/discover`, sin sesiones); `antigua`: `initialize` de 2025. */
  readonly era: 'moderna' | 'antigua';
  /** El `tools/list` completo, tal como lo publica el servidor (contenido NO confiable: clasificar antes de usar). */
  listarOperaciones(): Promise<Tool[]>;
  /** Llama a una operación con su definición FIJADA. Lanza `ErrorMcp`. */
  llamar(definicion: Tool, argumentos: Record<string, unknown>): Promise<ResultadoDeOperacion>;
}

type Opciones = { timeout: number; signal: AbortSignal };

function crearCliente(validador: ValidadorAcotado, version: ModoDeVersion): Client {
  const cliente = new Client(INFO_DEL_CLIENTE, {
    capabilities: {},
    inputRequired: { autoFulfill: false },
    versionNegotiation: { mode: version },
    jsonSchemaValidator: validador,
    listMaxPages: MAX_PAGINAS_DE_LISTADO,
  });
  cliente.onerror = () => {};
  return cliente;
}

function crearTransporte(o: OpcionesDeConexion, tiempoMs: number): StreamableHTTPClientTransport {
  const red: PoliticaDeRed = { ...o.red, hostsPermitidos: o.servidor.hostsPermitidos, tiempoMs };
  return new StreamableHTTPClientTransport(o.servidor.url, {
    fetch: crearFetchSeguro(red, { tipo: 'transporte', servidor: o.servidor.url }),
    ...(o.autenticacion && { authProvider: o.autenticacion }),
    // Con `redirect: 'error'` el SDK no intenta seguir redirecciones; `pedir` además las convierte en error.
    requestInit: { redirect: 'error' },
    reconnectionOptions: { maxRetries: 0, initialReconnectionDelay: 1_000, maxReconnectionDelay: 1_000, reconnectionDelayGrowFactor: 1 },
    // Ampliar permisos exige a la persona en pantalla: nunca una reautorización automática.
    onInsufficientScope: 'throw',
    maxStepUpRetries: 0,
  });
}

function conexion(cliente: Client, validador: ValidadorAcotado, opciones: Opciones): ConexionMcp {
  return {
    era: cliente.getProtocolEra() === 'modern' ? 'moderna' : 'antigua',
    async listarOperaciones() {
      const r = await cliente.listTools(undefined, { ...opciones, cacheMode: 'bypass' });
      if (r.tools.length > MAX_OPERACIONES) throw new ErrorMcp('protocolo', 'demasiadas_operaciones');
      return r.tools;
    },
    async llamar(definicion, argumentos) {
      const v = validarArgumentos(validador, definicion.inputSchema, argumentos);
      if (!v.ok) throw new ErrorMcp('argumentos_invalidos', v.error);
      const r = await cliente.callTool({ name: definicion.name, arguments: argumentos }, { ...opciones, toolDefinition: definicion });
      // Defensa extra: un resultado que no sea «completo» nunca se toma como respuesta.
      const tipo = (r as { resultType?: unknown }).resultType;
      if (tipo !== undefined && tipo !== 'complete') throw new ErrorMcp('entrada_requerida_no_soportada');
      return { contenido: r.content, estructurado: r.structuredContent, esError: r.isError === true };
    },
  };
}

/**
 * Abre una conexión, corre `fn` y la cierra siempre. Todo error sale como `ErrorMcp`. Al vencer el tiempo total (o
 * cancelarse) se aborta la petición en curso y se rechaza en ese momento; antes de devolver se espera, eso sí, el
 * refresco del token que haya quedado en curso, para que lo rotado quede confirmado.
 */
export async function conConexionMcp<T>(o: OpcionesDeConexion, fn: (c: ConexionMcp) => Promise<T>): Promise<T> {
  const tiempoMs = Math.min(o.tiempoMs ?? TIEMPO_POR_LLAMADA_MS, TIEMPO_POR_LLAMADA_MS);
  const validador = new ValidadorAcotado();
  const cliente = crearCliente(validador, o.servidor.version);
  try {
    return await conTope({ tiempoMs, senal: o.senal }, async (senal) => {
      const opciones: Opciones = { timeout: tiempoMs, signal: senal };
      await cliente.connect(crearTransporte(o, tiempoMs), opciones);
      return fn(conexion(cliente, validador, opciones));
    });
  } catch (error) {
    throw aErrorMcp(error);
  } finally {
    await cliente.close().catch(() => {});
    await o.autenticacion?.esperarRefresco?.();
  }
}
