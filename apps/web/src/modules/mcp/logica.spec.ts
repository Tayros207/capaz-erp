import { describe, expect, it } from 'vitest';
import type { ServidorMcp } from '@capaz/shared';
import { estadoEnElServidor } from './api.ts';
import { destinoDeInicioDeSesion, empresaEncendida, estadoDeMiConexion, fichaDeConexion, fichaEnPausa, hayConexionCreada, leerRetorno, mensajeDeFalloDeConexion, puedeAdministrar, puedeQuitar, sitioDe, AVISO_APAGADO_EN_SERVIDOR } from './logica.ts';

const servidor = (x: Partial<ServidorMcp> = {}): ServidorMcp => ({ id: 's1', catalogo: 'notion', nombre: 'Notion', url: 'https://mcp.notion.com', estado: 'activo', operacionesNuevas: 'escritura', sinConfirmar: true, miCuenta: null, ...x });

describe('mi conexión', () => {
  it('sin activar y apagada mandan sobre mi cuenta', () => {
    expect(estadoDeMiConexion(servidor({ id: null, estado: null }))).toBe('sin_activar');
    expect(estadoDeMiConexion(servidor({ estado: 'apagado', miCuenta: 'activa' }))).toBe('servidor_apagado');
  });

  it('cada estado ofrece el botón que toca', () => {
    expect(fichaDeConexion(estadoDeMiConexion(servidor())).boton).toBe('Conectar mi cuenta');
    expect(fichaDeConexion('activa').boton).toBeNull();
    expect(fichaDeConexion('reconectar')).toMatchObject({ insignia: 'Vuelve a conectar', boton: 'Volver a conectar' });
    expect(fichaDeConexion('pendiente').boton).toBe('Terminar de conectar');
    expect(fichaDeConexion('sin_activar').boton).toBeNull();
  });

  it('lo propio se puede quitar aunque la plataforma esté apagada', () => {
    expect(puedeQuitar(servidor({ estado: 'apagado', miCuenta: 'activa' }))).toBe(true);
    expect(puedeQuitar(servidor())).toBe(false);
  });
});

describe('cuando por ahora no se puede usar', () => {
  it('no ofrece ningún botón de conectar y dice si queda una cuenta guardada', () => {
    expect(fichaEnPausa(false)).toMatchObject({ insignia: 'No disponible', boton: null });
    expect(fichaEnPausa(true).texto).toContain('quitarla');
  });
});

describe('a dónde se manda el navegador', () => {
  it('acepta https y muestra el sitio', () => {
    expect(destinoDeInicioDeSesion('https://mcp.notion.com/authorize?state=x')).toMatchObject({ sitio: 'mcp.notion.com' });
  });

  it('http solo vale en la propia máquina', () => {
    expect(destinoDeInicioDeSesion('http://127.0.0.1:4000/autorizar')).toMatchObject({ sitio: '127.0.0.1:4000' });
    expect(destinoDeInicioDeSesion('http://ejemplo.com/autorizar')).toBeNull();
  });

  it('nunca otro esquema, texto suelto ni direcciones con usuario', () => {
    for (const malo of ['javascript:alert(1)', 'data:text/html,x', 'no es una dirección', '/relativa', 'https://notion.com@malo.com/x']) expect(destinoDeInicioDeSesion(malo)).toBeNull();
  });

  it('un dominio disfrazado se ve en su forma real', () => {
    expect(destinoDeInicioDeSesion('https://nоtion.com/a')?.sitio.startsWith('xn--')).toBe(true);
  });

  it('el sitio de una dirección ilegible es el texto tal cual', () => {
    expect(sitioDe('https://a.com/ruta')).toBe('a.com');
    expect(sitioDe('raro')).toBe('raro');
  });
});

describe('la vuelta del inicio de sesión', () => {
  it('recoge solo los parámetros del protocolo', () => {
    expect(leerRetorno('?state=abc&code=123&iss=https%3A%2F%2Fa.com&otro=1')).toEqual({ state: 'abc', code: '123', iss: 'https://a.com' });
    expect(leerRetorno('?state=abc&error=access_denied')).toEqual({ state: 'abc', error: 'access_denied' });
  });

  it('sin state no hay nada que terminar', () => {
    expect(leerRetorno('')).toBeNull();
    expect(leerRetorno('?code=123')).toBeNull();
  });
});

describe('avisos y permisos', () => {
  it('«apagado» se explica sin parecer un error de la persona', () => {
    expect(mensajeDeFalloDeConexion('apagado', 'x')).toBe(AVISO_APAGADO_EN_SERVIDOR);
    expect(mensajeDeFalloDeConexion('conflicto', 'La autorización tardó demasiado.')).toBe('La autorización tardó demasiado.');
  });

  it('administrar exige permiso y rol', () => {
    const yo = (rol: string, permisos: string[]) => ({ permisos, empresa: { id: 'e', nombre: 'E', rol } });
    expect(puedeAdministrar(yo('owner', ['mcp:administrar']))).toBe(true);
    expect(puedeAdministrar(yo('admin', ['mcp:administrar']))).toBe(true);
    expect(puedeAdministrar(yo('member', ['mcp:administrar']))).toBe(false);
    expect(puedeAdministrar(yo('admin', ['mcp:usar']))).toBe(false);
    expect(puedeAdministrar(null)).toBe(false);
  });

  it('sin conexión creada el interruptor está encendido', () => {
    expect(empresaEncendida([{ codigo: 'mcp', estado: null }])).toBe(true);
    expect(hayConexionCreada([{ codigo: 'mcp', estado: null }])).toBe(false);
    expect(empresaEncendida([{ codigo: 'mcp', estado: 'desactivada' }])).toBe(false);
  });

  it('el estado del servidor sale del documento público', async () => {
    const con = (status: number) => (async () => new Response('{}', { status })) as typeof fetch;
    expect(await estadoEnElServidor(con(200))).toBe('encendido');
    expect(await estadoEnElServidor(con(404))).toBe('apagado');
    expect(await estadoEnElServidor(con(502))).toBe('desconocido');
    expect(await estadoEnElServidor((async () => { throw new Error('sin red'); }) as typeof fetch)).toBe('desconocido');
  });
});
