import { createHash, randomBytes } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { CredencialesMcp } from './oauth.js';
import type { AlmacenDeCredenciales, CredencialesVersionadas } from './tokens.js';

// SERVIDOR MCP SIMULADO, solo para pruebas (el nombre `pruebas.ts` lo deja fuera del build de producción).
// Escucha en 127.0.0.1 (sin red externa) y hace de servidor MCP (era moderna 2026-07-28 o antigua 2025) y de
// servidor de autorización OAuth (metadatos RFC 9728/8414, registro dinámico, código con PKCE S256, refresco con
// ROTACIÓN y detección de reuso como Notion: reusar un token de refresco ya rotado revoca todo).

export type HerramientaSimulada = {
  name: string;
  title?: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  annotations?: Record<string, unknown>;
};

/** Cómo contesta `tools/call` a una herramienta. */
export type Comportamiento = 'texto' | 'sse' | 'entrada_requerida' | 'lento' | 'enorme' | 'redireccion' | 'error_de_herramienta';

export type OpcionesDelSimulado = {
  era?: 'moderna' | 'antigua';
  requiereToken?: boolean;
  sinS256?: boolean;
  cimd?: boolean;
  registroDinamico?: boolean;
  issEnRetorno?: boolean;
  expiraEnSeg?: number;
  /** Origen del servidor de autorización que anuncia (por defecto, el propio). Para probar un emisor ajeno. */
  autorizacionEn?: string | null;
  /** Demora de cada respuesta, para probar topes de tiempo. */
  retrasoMs?: number;
};

export type PeticionVista = { metodo: string; ruta: string; rpc: string | null; params: Record<string, unknown> | null; autorizacion: string | null };

type Codigo = { clientId: string; redirectUri: string; desafio: string; recurso: string | null };
type JsonRpc = { jsonrpc?: string; id?: string | number; method?: string; params?: Record<string, unknown> };

const HERRAMIENTAS_INICIALES: HerramientaSimulada[] = [
  {
    name: 'buscar',
    description: 'Busca páginas.',
    inputSchema: { type: 'object', properties: { consulta: { type: 'string', minLength: 1 } }, required: ['consulta'], additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  { name: 'crear_pagina', description: 'Crea una página.', inputSchema: { type: 'object', properties: { titulo: { type: 'string' } }, required: ['titulo'] } },
];

const sha256url = (s: string) => createHash('sha256').update(s).digest('base64url');
const azar = () => randomBytes(16).toString('hex');

function leer(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolver) => {
    let cuerpo = '';
    req.on('data', (c) => (cuerpo += c));
    req.on('end', () => resolver(cuerpo));
  });
}

const json = (res: http.ServerResponse, estado: number, datos: unknown, extra: Record<string, string> = {}) =>
  void res.writeHead(estado, { 'content-type': 'application/json', ...extra }).end(JSON.stringify(datos));

export class ServidorMcpSimulado {
  readonly peticiones: PeticionVista[] = [];
  herramientas: HerramientaSimulada[] = structuredClone(HERRAMIENTAS_INICIALES);
  comportamiento: Record<string, Comportamiento> = {};
  respuestas: Record<string, string> = {};
  /** `structuredContent` por herramienta. */
  estructurado: Record<string, unknown> = {};
  /** Campos que se agregan (o pisan) en cada respuesta de token. */
  extraDeToken: Record<string, unknown> = {};
  /** `token_endpoint_auth_method` que devuelve el registro dinámico. */
  metodoDeRegistro = 'none';
  readonly clientes = new Map<string, { redirectUris: string[] }>();
  readonly accesos = new Set<string>();
  /** Token de refresco → `vigente` o `rotado`. */
  readonly refrescos = new Map<string, 'vigente' | 'rotado'>();
  llamadasDeRefresco = 0;
  revocado = false;
  private readonly codigos = new Map<string, Codigo>();
  private servidor!: http.Server;
  private puerto = 0;

  private constructor(readonly o: Required<OpcionesDelSimulado>) {}

  static async iniciar(o: OpcionesDelSimulado = {}): Promise<ServidorMcpSimulado> {
    const s = new ServidorMcpSimulado({ era: 'moderna', requiereToken: true, sinS256: false, cimd: false, registroDinamico: true, issEnRetorno: true, expiraEnSeg: 3600, autorizacionEn: null, retrasoMs: 0, ...o });
    s.servidor = http.createServer((req, res) => void s.atender(req, res));
    await new Promise<void>((r) => s.servidor.listen(0, '127.0.0.1', r));
    s.puerto = (s.servidor.address() as AddressInfo).port;
    return s;
  }

  get origen(): string {
    return `http://127.0.0.1:${this.puerto}`;
  }

  get url(): string {
    return `${this.origen}/mcp`;
  }

  get host(): string {
    return `127.0.0.1:${this.puerto}`;
  }

  cerrar(): Promise<void> {
    this.servidor.closeAllConnections();
    return new Promise((r) => this.servidor.close(() => r()));
  }

  /** Da de alta un par acceso/refresco sin pasar por la autorización (para probar el refresco). */
  emitirTokens(): { access_token: string; refresh_token: string } {
    const access = `acc-${azar()}`;
    const refresh = `ref-${azar()}`;
    this.accesos.add(access);
    this.refrescos.set(refresh, 'vigente');
    return { access_token: access, refresh_token: refresh };
  }

  /** Lo que haría la persona al pulsar «Permitir»: valida la URL de autorización y devuelve los parámetros de vuelta. */
  autorizar(urlDeAutorizacion: string): { code: string; state: string; iss?: string } {
    const u = new URL(urlDeAutorizacion);
    const p = (n: string) => u.searchParams.get(n);
    if (u.origin !== this.origen || u.pathname !== '/authorize' || p('response_type') !== 'code' || p('code_challenge_method') !== 'S256') throw new Error('URL de autorización inesperada');
    const clientId = p('client_id') ?? '';
    const redirectUri = p('redirect_uri') ?? '';
    if (!this.o.cimd && !this.clientes.get(clientId)?.redirectUris.includes(redirectUri)) throw new Error('cliente o retorno no registrados');
    const code = `cod-${azar()}`;
    this.codigos.set(code, { clientId, redirectUri, desafio: p('code_challenge') ?? '', recurso: p('resource') });
    return { code, state: p('state') ?? '', ...(this.o.issEnRetorno && { iss: this.origen }) };
  }

  private async atender(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const cuerpo = await leer(req);
    const ruta = new URL(req.url ?? '/', this.origen).pathname;
    let rpc: JsonRpc | null = null;
    if (ruta === '/mcp' && req.method === 'POST') rpc = JSON.parse(cuerpo || '{}') as JsonRpc;
    this.peticiones.push({ metodo: req.method ?? '', ruta, rpc: rpc?.method ?? null, params: rpc?.params ?? null, autorizacion: req.headers.authorization ?? null });
    if (this.o.retrasoMs > 0) await new Promise((r) => setTimeout(r, this.o.retrasoMs));
    if (req.method === 'GET' && ruta === '/.well-known/oauth-protected-resource/mcp') return json(res, 200, { resource: this.url, authorization_servers: [this.o.autorizacionEn ?? this.origen] });
    if (req.method === 'GET' && ruta === '/.well-known/oauth-authorization-server') return json(res, 200, this.metadatos());
    if (req.method === 'POST' && ruta === '/register' && this.o.registroDinamico) return this.registrar(cuerpo, res);
    if (req.method === 'POST' && ruta === '/token') return this.token(new URLSearchParams(cuerpo), res);
    if (ruta === '/mcp' && req.method === 'POST') return this.mcp(req, rpc!, res);
    if (ruta === '/mcp') return void res.writeHead(405).end();
    json(res, 404, { error: 'no_encontrado' });
  }

  private metadatos(): Record<string, unknown> {
    return {
      issuer: this.origen,
      authorization_endpoint: `${this.origen}/authorize`,
      token_endpoint: `${this.origen}/token`,
      ...(this.o.registroDinamico && { registration_endpoint: `${this.origen}/register` }),
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: this.o.sinS256 ? ['plain'] : ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      authorization_response_iss_parameter_supported: this.o.issEnRetorno,
      client_id_metadata_document_supported: this.o.cimd,
    };
  }

  private registrar(cuerpo: string, res: http.ServerResponse): void {
    const datos = JSON.parse(cuerpo) as { redirect_uris?: string[] };
    const clientId = `cli-${azar()}`;
    this.clientes.set(clientId, { redirectUris: datos.redirect_uris ?? [] });
    json(res, 201, { ...datos, client_id: clientId, token_endpoint_auth_method: this.metodoDeRegistro });
  }

  private emitir(res: http.ServerResponse): void {
    const t = this.emitirTokens();
    json(res, 200, { ...t, token_type: 'Bearer', expires_in: this.o.expiraEnSeg, ...this.extraDeToken });
  }

  private token(p: URLSearchParams, res: http.ServerResponse): void {
    if (p.get('grant_type') === 'authorization_code') {
      const c = this.codigos.get(p.get('code') ?? '');
      this.codigos.delete(p.get('code') ?? '');
      const pkce = c && sha256url(p.get('code_verifier') ?? '') === c.desafio;
      if (!c || !pkce || c.clientId !== p.get('client_id') || c.redirectUri !== p.get('redirect_uri') || c.recurso !== p.get('resource')) return json(res, 400, { error: 'invalid_grant' });
      return this.emitir(res);
    }
    if (p.get('grant_type') === 'refresh_token') {
      this.llamadasDeRefresco++;
      const rt = p.get('refresh_token') ?? '';
      if (this.revocado || this.refrescos.get(rt) !== 'vigente') {
        // Reusar un token ya rotado: se revoca TODA la conexión (como Notion).
        if (this.refrescos.get(rt) === 'rotado') this.revocar();
        return json(res, 400, { error: 'invalid_grant' });
      }
      this.refrescos.set(rt, 'rotado');
      return this.emitir(res);
    }
    json(res, 400, { error: 'unsupported_grant_type' });
  }

  private revocar(): void {
    this.revocado = true;
    this.accesos.clear();
    for (const k of this.refrescos.keys()) this.refrescos.set(k, 'rotado');
  }

  private mcp(req: http.IncomingMessage, m: JsonRpc, res: http.ServerResponse): void {
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    if (this.o.requiereToken && (!token || !this.accesos.has(token))) {
      return json(res, 401, { error: 'invalid_token' }, { 'www-authenticate': `Bearer resource_metadata="${this.origen}/.well-known/oauth-protected-resource/mcp"` });
    }
    if (m.id === undefined) return void res.writeHead(202).end();
    const ok = (result: Record<string, unknown>) => json(res, 200, { jsonrpc: '2.0', id: m.id, result: this.resultado(result) });
    const error = (code: number, message: string) => json(res, 200, { jsonrpc: '2.0', id: m.id, error: { code, message } });
    const moderna = this.o.era === 'moderna';
    switch (m.method) {
      case 'server/discover':
        return moderna ? ok({ supportedVersions: ['2026-07-28'], capabilities: { tools: {} }, ttlMs: 0, cacheScope: 'private' }) : error(-32601, 'Method not found');
      case 'initialize':
        return ok({ protocolVersion: '2025-11-25', capabilities: { tools: {} }, serverInfo: { name: 'simulado', version: '1.0.0' } });
      case 'tools/list':
        return ok({ tools: this.herramientas, ...(moderna && { ttlMs: 0, cacheScope: 'private' }) });
      case 'tools/call':
        return this.llamada(m, res);
      default:
        return error(-32601, 'Method not found');
    }
  }

  /** En la era moderna todo resultado lleva `resultType` (si no, el cliente lo rechaza, como pide la especificación). */
  private resultado(r: Record<string, unknown>): Record<string, unknown> {
    return this.o.era === 'moderna' ? { resultType: 'complete', ...r } : r;
  }

  private llamada(m: JsonRpc, res: http.ServerResponse): void {
    const nombre = typeof m.params?.name === 'string' ? m.params.name : '';
    const modo = this.comportamiento[nombre] ?? 'texto';
    const texto = this.respuestas[nombre] ?? `ok ${nombre} ${JSON.stringify(m.params?.arguments ?? {})}`;
    const contenido = this.resultado({ content: [{ type: 'text', text: texto }], ...(nombre in this.estructurado && { structuredContent: this.estructurado[nombre] }) });
    const ok = (result: Record<string, unknown>) => json(res, 200, { jsonrpc: '2.0', id: m.id, result: this.resultado(result) });
    switch (modo) {
      case 'sse':
        return void res
          .writeHead(200, { 'content-type': 'text/event-stream' })
          .end(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: m.id, result: contenido })}\n\n`);
      case 'entrada_requerida':
        return ok({ resultType: 'input_required', requestState: 'estado-opaco' });
      case 'lento':
        return void setTimeout(() => ok(contenido), 3_000);
      case 'enorme':
        return ok({ content: [{ type: 'text', text: 'x'.repeat(3_000_000) }] });
      case 'redireccion':
        return void res.writeHead(307, { location: `${this.origen}/otro` }).end();
      case 'error_de_herramienta':
        return ok({ ...contenido, isError: true });
      default:
        return ok(contenido);
    }
  }
}

// ---- Persistencia simulada de credenciales (la real es del bloque B) -------------------------------------------------

/** La «fila» de una cuenta, compartida entre «procesos». El candado es una cola: uno a la vez, como `for update`. */
export class FilaDeCuentaSimulada {
  actual: CredencialesVersionadas | null = null;
  readonly eventos: string[] = [];
  falloAlConfirmar = false;
  marcadaParaReconectar: string | null = null;
  private cola: Promise<unknown> = Promise.resolve();

  /** Un almacén por «proceso»: claves distintas no comparten el refresco en curso de un mismo proceso. */
  almacen(clave: string): AlmacenDeCredenciales {
    return {
      clave,
      leer: async () => structuredClone(this.actual),
      bajoCandado: (fn) => this.bajoCandado(fn),
      marcarParaReconectar: async (motivo) => {
        this.marcadaParaReconectar = motivo;
      },
    };
  }

  private bajoCandado(fn: (v: CredencialesVersionadas | null) => Promise<CredencialesMcp | null>): Promise<CredencialesVersionadas | null> {
    const r = this.cola.then(async () => {
      const vigente = structuredClone(this.actual);
      const nuevas = await fn(vigente);
      if (!nuevas) return vigente;
      if (this.falloAlConfirmar) throw new Error('falló la confirmación');
      this.actual = { credenciales: nuevas, version: (vigente?.version ?? 0) + 1 };
      this.eventos.push(`confirmado:${nuevas.accessToken}`);
      return structuredClone(this.actual);
    });
    this.cola = r.catch(() => {});
    return r;
  }
}

/** Credenciales de una cuenta contra el simulado (como si ya se hubiera conectado). */
export function credencialesDePrueba(s: ServidorMcpSimulado, t: { access_token: string; refresh_token: string | null }, expiraEn: number | null): CredencialesMcp {
  return {
    version: 1,
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiraEn,
    alcance: null,
    recurso: s.url,
    servidorUrl: s.url,
    metadatos: { emisor: s.origen, autorizacion: `${s.origen}/authorize`, token: `${s.origen}/token`, registro: `${s.origen}/register`, issSoportado: true, cimdSoportado: false, metodosDeToken: ['none'] },
    cliente: { emisor: s.origen, redirectUri: 'http://127.0.0.1/conecta/retorno', origen: 'dinamico', clientId: 'cli-prueba', clientSecret: null, metodoDeToken: 'none' },
  };
}
