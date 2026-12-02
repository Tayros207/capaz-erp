import { describe, expect, it } from 'vitest';
import { rutaSinSecretos } from './http-logger.js';
import { crearLogger } from './logger.js';

function capturar() {
  const lineas: string[] = [];
  return { lineas, salida: { write: (s: string) => void lineas.push(s) } };
}

describe('crearLogger', () => {
  it('escribe JSON con el servicio y la hora', () => {
    const { lineas, salida } = capturar();
    crearLogger('production', salida).info({ requestId: 'r1' }, 'hola');
    const r = JSON.parse(lineas[0]!);
    expect(r).toMatchObject({ servicio: 'capaz-api', requestId: 'r1', msg: 'hola' });
    expect(r.time).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('oculta contraseñas, tokens y cookies', () => {
    const { lineas, salida } = capturar();
    crearLogger('production', salida).info(
      { usuario: { password: 'clave-123', token: 'tok-456' }, req: { headers: { cookie: 'sesion=abc' } } },
      'x',
    );
    const texto = lineas[0]!;
    for (const secreto of ['clave-123', 'tok-456', 'sesion=abc']) expect(texto).not.toContain(secreto);
    expect(texto).toContain('[oculto]');
  });

  it('en pruebas no escribe nada', () => {
    const { lineas, salida } = capturar();
    crearLogger('test', salida).error('no debe salir');
    expect(lineas).toHaveLength(0);
  });
});

describe('rutaSinSecretos', () => {
  it('borra la llave de los enlaces públicos y la query, y deja lo demás igual', () => {
    expect(rutaSinSecretos('/api/v1/p/AbC_123-x?a=1')).toBe('/api/v1/p/***');
    expect(rutaSinSecretos('/api/v1/c/AbC_123-x/aprobar')).toBe('/api/v1/c/***/aprobar');
    // La ruta se atiende sin distinguir mayúsculas: tampoco así queda la llave.
    expect(rutaSinSecretos('/API/V1/P/AbC_123-x')).toBe('/API/V1/P/***');
    expect(rutaSinSecretos('/api/v1/herramientas/pedido_ver?x=1')).toBe('/api/v1/herramientas/pedido_ver');
    expect(rutaSinSecretos('/api/v1/plataforma/herramientas/x')).toBe('/api/v1/plataforma/herramientas/x');
  });
});
