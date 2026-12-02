import { describe, expect, it } from 'vitest';
import { resolverServidor, ServidorInvalido, validarUrlDeServidor } from './catalogo.js';
import {
  aadDeCuenta,
  debeRefrescar,
  documentoDeCliente,
  elegirRegistro,
  estadoCoincide,
  hashDeEstado,
  nuevoEstado,
  OAuthNoValido,
  recursoPara,
  validarMetadatosDelEmisor,
  validarUrlDeRetorno,
  vencimiento,
  type MetadatosCrudos,
} from './reglas-oauth.js';

const metadatos = (extra: Partial<MetadatosCrudos> = {}): MetadatosCrudos => ({
  issuer: 'https://auth.ejemplo.com',
  authorization_endpoint: 'https://auth.ejemplo.com/authorize',
  token_endpoint: 'https://auth.ejemplo.com/token',
  registration_endpoint: 'https://auth.ejemplo.com/register',
  response_types_supported: ['code'],
  code_challenge_methods_supported: ['S256'],
  authorization_response_iss_parameter_supported: true,
  ...extra,
});
const red = { permitirLocales: false, hostsPermitidos: null };
const motivo = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e instanceof OAuthNoValido ? e.motivo : 'otro';
  }
  return null;
};

describe('state de un solo uso', () => {
  it('es largo, al azar, y se compara por hash', () => {
    const a = nuevoEstado();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(nuevoEstado()).not.toBe(a);
    expect(estadoCoincide(a, hashDeEstado(a))).toBe(true);
    expect(estadoCoincide(`${a}x`, hashDeEstado(a))).toBe(false);
    expect(estadoCoincide(undefined, hashDeEstado(a))).toBe(false);
    expect(estadoCoincide(a, 'no-es-hash')).toBe(false);
  });
});

describe('metadatos del emisor', () => {
  it('exige S256 anunciado y el flujo con código', () => {
    expect(motivo(() => validarMetadatosDelEmisor(metadatos({ code_challenge_methods_supported: undefined }), red))).toBe('sin_s256');
    expect(motivo(() => validarMetadatosDelEmisor(metadatos({ code_challenge_methods_supported: ['plain'] }), red))).toBe('sin_s256');
    expect(motivo(() => validarMetadatosDelEmisor(metadatos({ response_types_supported: ['token'] }), red))).toBe('sin_code');
  });

  it('exige https y, para lo que pide Capaz (token, registro), los hosts permitidos', () => {
    expect(motivo(() => validarMetadatosDelEmisor(metadatos({ token_endpoint: 'http://auth.ejemplo.com/token' }), red))).toBe('endpoint_inseguro');
    const conHosts = { permitirLocales: false, hostsPermitidos: ['auth.ejemplo.com'] };
    expect(motivo(() => validarMetadatosDelEmisor(metadatos({ token_endpoint: 'https://otro.ejemplo.com/token' }), conHosts))).toBe('host_no_permitido');
    // La de autorización la abre el navegador de la persona: no tiene que estar en la lista.
    const m = validarMetadatosDelEmisor(metadatos({ authorization_endpoint: 'https://login.ejemplo.com/a' }), conHosts);
    expect(m).toMatchObject({ emisor: 'https://auth.ejemplo.com', token: 'https://auth.ejemplo.com/token', issSoportado: true, cimdSoportado: false });
  });
});

describe('recurso (RFC 8707)', () => {
  const servidor = new URL('https://mcp.ejemplo.com/mcp');
  it('acepta el declarado si es el mismo origen y contiene la ruta; si no hay, la URL del servidor', () => {
    expect(recursoPara(servidor, undefined)).toBe('https://mcp.ejemplo.com/mcp');
    expect(recursoPara(servidor, 'https://mcp.ejemplo.com/mcp')).toBe('https://mcp.ejemplo.com/mcp');
    expect(recursoPara(servidor, 'https://mcp.ejemplo.com')).toBe('https://mcp.ejemplo.com');
    expect(motivo(() => recursoPara(servidor, 'https://otro.ejemplo.com/mcp'))).toBe('recurso_no_coincide');
    expect(motivo(() => recursoPara(servidor, 'https://mcp.ejemplo.com/mcp/otro'))).toBe('recurso_no_coincide');
    expect(motivo(() => recursoPara(new URL('https://mcp.ejemplo.com/mcpx'), 'https://mcp.ejemplo.com/mcp'))).toBe('recurso_no_coincide');
  });
});

describe('registro del cliente', () => {
  const m = validarMetadatosDelEmisor(metadatos(), red);
  it('prefiere CIMD si se anuncia y hay documento; si no, registro dinámico; si no, no conecta', () => {
    expect(elegirRegistro({ ...m, cimdSoportado: true }, 'https://capaz.ejemplo/oauth/cliente.json')).toBe('cimd');
    expect(elegirRegistro({ ...m, cimdSoportado: true }, null)).toBe('dinamico');
    expect(elegirRegistro(m, 'https://capaz.ejemplo/oauth/cliente.json')).toBe('dinamico');
    expect(motivo(() => elegirRegistro({ ...m, registro: null }, null))).toBe('sin_registro_de_cliente');
  });

  it('el documento es de un cliente público con PKCE y refresco', () => {
    expect(documentoDeCliente({ nombre: 'Capaz', redirectUri: 'https://capaz.ejemplo/conecta/retorno', clientId: 'https://capaz.ejemplo/c.json' })).toEqual({
      client_id: 'https://capaz.ejemplo/c.json',
      client_name: 'Capaz',
      redirect_uris: ['https://capaz.ejemplo/conecta/retorno'],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      application_type: 'web',
    });
  });

  it('la dirección de retorno es https, sin usuario ni fragmento', () => {
    expect(validarUrlDeRetorno('https://capaz.ejemplo/conecta/retorno', false).pathname).toBe('/conecta/retorno');
    for (const malo of ['http://capaz.ejemplo/r', 'https://u:p@capaz.ejemplo/r', 'https://capaz.ejemplo/r#x', 'nada']) expect(motivo(() => validarUrlDeRetorno(malo, false))).toBe('retorno_invalido');
  });
});

describe('tokens y cifrado', () => {
  it('refresca dentro del margen y no sin vencimiento conocido', () => {
    expect(debeRefrescar(10_000 + 60_000, 10_000)).toBe(true);
    expect(debeRefrescar(10_000 + 10 * 60_000, 10_000)).toBe(false);
    expect(debeRefrescar(null, 10_000)).toBe(false);
    expect(vencimiento(3600, 1_000)).toBe(1_000 + 3_600_000);
    expect(vencimiento(undefined, 1_000)).toBeNull();
    expect(vencimiento(-5, 1_000)).toBeNull();
    expect(vencimiento(10 ** 12, 1_000)).toBeNull();
  });

  it('el contexto del cifrado ata el secreto a empresa, persona y cuenta', () => {
    expect(aadDeCuenta('e1', 'u1', 'c1')).toBe('mcp-cuenta:e1:u1:c1');
    expect(aadDeCuenta('e1', 'u2', 'c1')).not.toBe(aadDeCuenta('e1', 'u1', 'c1'));
  });
});

describe('servidores: catálogo y a medida', () => {
  it('uno de catálogo usa la URL y los hosts del código; la política más estricta gana', () => {
    const r = resolverServidor({ catalogo: 'notion', url: null, operacionesNuevas: 'apagada' }, false);
    expect(r.url.href).toBe('https://mcp.notion.com/mcp');
    expect(r.hostsPermitidos).toEqual(['mcp.notion.com']);
    expect(r.operacionesNuevas).toBe('apagada');
    expect(resolverServidor({ catalogo: 'notion', url: null, operacionesNuevas: 'escritura' }, false).operacionesNuevas).toBe('escritura');
    expect(() => resolverServidor({ catalogo: 'toString', url: null, operacionesNuevas: 'apagada' }, false)).toThrow(ServidorInvalido);
  });

  it('uno a medida: https, sin usuario ni fragmento, cualquier host público', () => {
    const r = resolverServidor({ catalogo: null, url: 'https://mcp.ejemplo.com/mcp', operacionesNuevas: 'apagada' }, false);
    expect(r).toMatchObject({ hostsPermitidos: null, version: 'auto', operacionesNuevas: 'apagada', catalogo: null });
    for (const malo of ['http://mcp.ejemplo.com', 'https://a:b@mcp.ejemplo.com', 'https://mcp.ejemplo.com/#x', 'ftp://x', 'x'.repeat(2_001)]) {
      expect(() => validarUrlDeServidor(malo, false)).toThrow(ServidorInvalido);
    }
    expect(validarUrlDeServidor('http://127.0.0.1:9/mcp', true).protocol).toBe('http:');
  });
});
