import { describe, expect, it } from 'vitest';
import { opcionesDeNode, PeticionFallida, validarDestinoDePeticion } from './pedir.js';

// Auditoría A7 (endurecimiento de destinos sin tocar `destinos.ts`) y A10 (la configuración https de `pedir`).
// Sin red: el resolver es inyectado y nada se conecta.

const publica = async () => ['93.184.216.34'];

async function codigo(p: Promise<unknown>): Promise<string> {
  const e = await p.then(
    () => null,
    (x: unknown) => x,
  );
  expect(e).toBeInstanceOf(PeticionFallida);
  return (e as PeticionFallida).codigo;
}

describe('auditoría A7 · destinos más estrictos que los de webhooks', () => {
  it('la lista de hosts se mira ANTES de consultar el DNS', async () => {
    let consultas = 0;
    const resolver = async () => {
      consultas++;
      return ['93.184.216.34'];
    };
    expect(await codigo(validarDestinoDePeticion('https://cualquiera.atacante.test/x', { permitirLocales: false, hostsPermitidos: ['mcp.notion.com'], resolver }))).toBe('host_no_permitido');
    expect(consultas).toBe(0);
  });

  it('IPv6 solo de 2000::/3 sin rangos especiales; IPv4 especiales de nube y de infraestructura', async () => {
    const prohibidas = [
      '64:ff9b:1::a9fe:a9fe', // NAT64 de uso local
      '::ffff:0:7f00:1', // IPv4 traducida
      '100::1', // descarte
      '2001:0:4136:e378:8000:63bf:3fff:fdd2', // Teredo
      '2001:20::1', // ORCHIDv2
      '2002:5db8:d822::1', // 6to4
      '3fff::1', // documentación (2024)
      'fd00:ec2::254', // metadatos de AWS (ULA)
      '168.63.129.16', // Azure
      '192.31.196.1', // AS112
      '192.52.193.1', // AMT
      '192.175.48.1', // AS112
    ];
    for (const ip of prohibidas) {
      expect([ip, await codigo(validarDestinoDePeticion('https://api.ejemplo.test/', { permitirLocales: false, resolver: async () => [ip] }))]).toEqual([ip, 'destino_no_permitido']);
    }
    for (const ip of ['2606:4700:4700::1111', '93.184.216.34']) {
      expect((await validarDestinoDePeticion('https://api.ejemplo.test/', { permitirLocales: false, resolver: async () => [ip] })).direccion).toBe(ip);
    }
  });

  it('basta UNA dirección prohibida entre las resueltas para rechazar', async () => {
    expect(await codigo(validarDestinoDePeticion('https://api.ejemplo.test/', { permitirLocales: false, resolver: async () => ['93.184.216.34', '64:ff9b:1::a9fe:a9fe'] }))).toBe('destino_no_permitido');
  });

  it('puerto 443, o 8443 en un servidor a medida; con lista de hosts, el host exacto', async () => {
    expect(await codigo(validarDestinoDePeticion('https://ejemplo.com:22/', { permitirLocales: false, resolver: publica }))).toBe('destino_no_permitido');
    expect(await codigo(validarDestinoDePeticion('https://ejemplo.com:6379/', { permitirLocales: false, resolver: publica }))).toBe('destino_no_permitido');
    expect((await validarDestinoDePeticion('https://ejemplo.com:8443/', { permitirLocales: false, resolver: publica })).url.port).toBe('8443');
    expect((await validarDestinoDePeticion('https://ejemplo.com:443/', { permitirLocales: false, resolver: publica })).url.port).toBe('');
    expect(await codigo(validarDestinoDePeticion('https://mcp.ejemplo.com:8443/', { permitirLocales: false, hostsPermitidos: ['mcp.ejemplo.com'], resolver: publica }))).toBe('host_no_permitido');
    expect(await codigo(validarDestinoDePeticion('https://mcp.ejemplo.com./', { permitirLocales: false, hostsPermitidos: ['mcp.ejemplo.com'], resolver: publica }))).toBe('host_no_permitido');
  });
});

describe('auditoría A10 · https: se conecta al NOMBRE con la dirección validada', () => {
  it('SNI y verificación del certificado contra el nombre; conexión a la IP fijada; sin reusar conexiones', async () => {
    const d = await validarDestinoDePeticion('https://api.ejemplo.test/ruta?x=1', { permitirLocales: false, resolver: publica });
    const o = opcionesDeNode(d, 'GET', {});
    expect(o).toMatchObject({ hostname: 'api.ejemplo.test', servername: 'api.ejemplo.test', port: 443, path: '/ruta?x=1', agent: false });
    expect(o.rejectUnauthorized).toBeUndefined();
    const visto = await new Promise<unknown[]>((r) => (o.lookup as unknown as (h: string, op: { all: boolean }, cb: (...a: unknown[]) => void) => void)('api.ejemplo.test', { all: true }, (...a) => r(a)));
    expect(visto).toEqual([null, [{ address: '93.184.216.34', family: 4 }]]);
  });
});
