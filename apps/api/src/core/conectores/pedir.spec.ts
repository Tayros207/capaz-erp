import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pedir, PeticionFallida, type OpcionesDePedir } from './pedir.js';

// Todo contra un servidor HTTP en 127.0.0.1 (con `permitirLocales`): sin red externa. El resolver inyectado hace que
// «api.ejemplo.test» apunte a 127.0.0.1 y cuenta las consultas, para comprobar que se resuelve una sola vez y se
// conecta a esa dirección. La configuración https (SNI y certificado contra el nombre) está en `pedir-destinos.spec.ts`.

type Recibido = { metodo: string; ruta: string; host: string | undefined; cuerpo: string; cabeceras: http.IncomingHttpHeaders };
let servidor: http.Server;
let puerto: number;
let recibidos: Recibido[] = [];

function responder(req: http.IncomingMessage, res: http.ServerResponse, cuerpo: string): void {
  const ruta = req.url ?? '/';
  if (ruta === '/eco') return void res.writeHead(201, { 'content-type': 'application/json', 'set-cookie': 'a=1', 'x-prueba': 'si' }).end(JSON.stringify({ cuerpo }));
  if (ruta === '/redirige') return void res.writeHead(302, { location: `http://127.0.0.1:${puerto}/eco` }).end();
  if (ruta === '/enorme') return void res.writeHead(200).end('x'.repeat(50_000));
  if (ruta === '/lento') return void setTimeout(() => res.writeHead(200).end('tarde'), 2_000);
  if (ruta === '/gzip') return void res.writeHead(200, { 'content-encoding': 'gzip' }).end(gzipSync('comprimido'));
  if (ruta === '/bomba') return void res.writeHead(200, { 'content-encoding': 'gzip' }).end(gzipSync(Buffer.alloc(5_000_000)));
  if (ruta === '/rara') return void res.writeHead(200, { 'content-encoding': 'zstd' }).end('??');
  res.writeHead(404).end();
}

beforeAll(async () => {
  servidor = http.createServer((req, res) => {
    let cuerpo = '';
    req.on('data', (c) => (cuerpo += c));
    req.on('end', () => {
      recibidos.push({ metodo: req.method ?? '', ruta: req.url ?? '', host: req.headers.host, cuerpo, cabeceras: req.headers });
      responder(req, res, cuerpo);
    });
  });
  await new Promise<void>((r) => servidor.listen(0, '127.0.0.1', r));
  puerto = (servidor.address() as AddressInfo).port;
});
afterAll(() => new Promise<void>((r) => servidor.close(() => r())));
beforeEach(() => {
  recibidos = [];
});

const base = (extra: Partial<OpcionesDePedir> = {}): OpcionesDePedir => ({ permitirLocales: true, tiempoMs: 1_000, maxBytesRespuesta: 10_000, ...extra });

async function fallo(p: Promise<unknown>): Promise<PeticionFallida> {
  const e = await p.then(
    () => null,
    (error: unknown) => error,
  );
  expect(e).toBeInstanceOf(PeticionFallida);
  return e as PeticionFallida;
}

describe('pedir: destinos', () => {
  it('conecta a la dirección validada con un solo DNS y devuelve estado, cabeceras y cuerpo', async () => {
    let consultas = 0;
    const resolver = async () => {
      consultas++;
      return ['127.0.0.1'];
    };
    const r = await pedir({ url: `http://api.ejemplo.test:${puerto}/eco`, metodo: 'POST', cabeceras: { 'Content-Type': 'text/plain', Host: 'otro', 'Content-Length': '999' }, cuerpo: 'hola' }, base({ resolver }));
    expect(r.estado).toBe(201);
    expect(JSON.parse(r.cuerpo.toString('utf8'))).toEqual({ cuerpo: 'hola' });
    expect(r.cabeceras['x-prueba']).toBe('si');
    expect(r.cabeceras['set-cookie']).toBeUndefined();
    expect(consultas).toBe(1);
    expect(recibidos[0]!.host).toBe(`api.ejemplo.test:${puerto}`);
    expect(recibidos[0]!.cabeceras['content-length']).toBe('4');
    expect(recibidos[0]!.cabeceras['accept-encoding']).toBe('identity');
  });

  it('sin `permitirLocales` rechaza http y direcciones privadas sin conectar', async () => {
    const e1 = await fallo(pedir({ url: `http://127.0.0.1:${puerto}/eco`, metodo: 'GET' }, base({ permitirLocales: false })));
    expect(e1.codigo).toBe('destino_no_permitido');
    const e2 = await fallo(pedir({ url: 'https://interno.ejemplo.test/eco', metodo: 'GET' }, base({ permitirLocales: false, resolver: async () => ['10.0.0.7'] })));
    expect(e2.codigo).toBe('destino_no_permitido');
    const e3 = await fallo(pedir({ url: 'https://metadatos.ejemplo.test/', metodo: 'GET' }, base({ permitirLocales: false, resolver: async () => ['93.184.216.34', '169.254.169.254'] })));
    expect(e3.codigo).toBe('destino_no_permitido');
    const e4 = await fallo(pedir({ url: 'https://usuario:clave@api.ejemplo.test/', metodo: 'GET' }, base({ permitirLocales: false, resolver: async () => ['93.184.216.34'] })));
    expect(e4.codigo).toBe('destino_no_permitido');
    expect(recibidos).toHaveLength(0);
  });

  it('respeta la lista de hosts permitidos (host exacto, con puerto)', async () => {
    const e = await fallo(pedir({ url: `http://127.0.0.1:${puerto}/eco`, metodo: 'GET' }, base({ hostsPermitidos: ['mcp.ejemplo.test'] })));
    expect(e.codigo).toBe('host_no_permitido');
    expect(recibidos).toHaveLength(0);
    const r = await pedir({ url: `http://127.0.0.1:${puerto}/eco`, metodo: 'GET' }, base({ hostsPermitidos: [`127.0.0.1:${puerto}`] }));
    expect(r.estado).toBe(201);
  });

  it('no sigue redirecciones: el destino del Location nunca se pide', async () => {
    const e = await fallo(pedir({ url: `http://127.0.0.1:${puerto}/redirige`, metodo: 'GET' }, base()));
    expect(e.codigo).toBe('redireccion_no_permitida');
    expect(recibidos.map((r) => r.ruta)).toEqual(['/redirige']);
  });
});

describe('pedir: topes de tamaño y de tiempo', () => {
  it('corta una respuesta más grande que el tope', async () => {
    expect((await fallo(pedir({ url: `http://127.0.0.1:${puerto}/enorme`, metodo: 'GET' }, base({ maxBytesRespuesta: 1_000 })))).codigo).toBe('respuesta_muy_grande');
  });

  it('descomprime gzip y corta una bomba de compresión por el tamaño descomprimido', async () => {
    const r = await pedir({ url: `http://127.0.0.1:${puerto}/gzip`, metodo: 'GET' }, base());
    expect(r.cuerpo.toString('utf8')).toBe('comprimido');
    expect(r.cabeceras['content-encoding']).toBeUndefined();
    expect((await fallo(pedir({ url: `http://127.0.0.1:${puerto}/bomba`, metodo: 'GET' }, base({ maxBytesRespuesta: 100_000 })))).codigo).toBe('respuesta_muy_grande');
    expect((await fallo(pedir({ url: `http://127.0.0.1:${puerto}/rara`, metodo: 'GET' }, base()))).codigo).toBe('codificacion_no_soportada');
  });

  it('el tiempo es total: vence con un servidor lento y con un DNS colgado', async () => {
    const inicio = Date.now();
    expect((await fallo(pedir({ url: `http://127.0.0.1:${puerto}/lento`, metodo: 'GET' }, base({ tiempoMs: 150 })))).codigo).toBe('tiempo_agotado');
    const colgado = () => new Promise<string[]>(() => {});
    expect((await fallo(pedir({ url: 'https://api.ejemplo.test/', metodo: 'GET' }, base({ tiempoMs: 150, resolver: colgado })))).codigo).toBe('tiempo_agotado');
    expect(Date.now() - inicio).toBeLessThan(1_500);
  });

  it('se cancela con la señal externa', async () => {
    const control = new AbortController();
    const p = pedir({ url: `http://127.0.0.1:${puerto}/lento`, metodo: 'GET' }, base({ tiempoMs: 5_000, senal: control.signal }));
    setTimeout(() => control.abort(), 50);
    expect((await fallo(p)).codigo).toBe('cancelada');
  });

  it('rechaza un cuerpo de salida más grande que el tope antes de conectar', async () => {
    expect((await fallo(pedir({ url: `http://127.0.0.1:${puerto}/eco`, metodo: 'POST', cuerpo: 'x'.repeat(2_000) }, base({ maxBytesCuerpo: 1_000 })))).codigo).toBe('cuerpo_muy_grande');
    expect(recibidos).toHaveLength(0);
  });

  it('los mensajes de error no llevan la dirección', async () => {
    const e = await fallo(pedir({ url: 'https://secreto.ejemplo.test/ruta?token=abc', metodo: 'GET' }, base({ permitirLocales: false, resolver: async () => ['10.1.2.3'] })));
    expect(`${e.message} ${e.detalle ?? ''}`).not.toMatch(/secreto|token|abc/);
  });
});
