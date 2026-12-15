import { describe, expect, it } from 'vitest';
import type { CuentaDeProveedorDto } from '@capaz/shared';
import {
  agruparPorProveedor, argumentosDeCuentaDeProveedor, botonesDeCuenta, conBanco, cuentaDeProveedorEnBlanco, etiquetaDeCuenta, numeroEnBloques, textoDeVerificacion, tiposDeNumeroDe,
  validarCuentaDeProveedor, validarNumero,
} from './logica-cuentas.ts';
import { SIN_PERMISOS_DE_PAGOS } from './logica-pagos.ts';

const cuenta = (p: Partial<CuentaDeProveedorDto>): CuentaDeProveedorDto => ({
  id: 'c', proveedorId: 'p1', proveedorNombre: 'Papelera', banco: 'bcp', tipoNumero: 'cuenta', ultimos4: '1234', titular: 'Papelera SAC', moneda: 'PEN', estado: 'verificada', reemplazaAId: null,
  creadaPor: 'u', creadaEn: '2026-12-01T10:00:00.000Z', verificadaPor: null, verificadaEn: null, inactivadaEn: null, motivoInactivacion: null, ...p,
});

describe('agruparPorProveedor', () => {
  it('ordena proveedores por nombre y cuentas: verificadas, por verificar, inactivas', () => {
    const grupos = agruparPorProveedor([
      cuenta({ id: 'a', proveedorId: 'p2', proveedorNombre: 'Zeta' }),
      cuenta({ id: 'b', estado: 'inactiva' }),
      cuenta({ id: 'c', estado: 'pendiente' }),
      cuenta({ id: 'd', estado: 'verificada' }),
    ]);
    expect(grupos.map((g) => g.proveedorNombre)).toEqual(['Papelera', 'Zeta']);
    expect(grupos[0]!.cuentas.map((c) => c.id)).toEqual(['d', 'c', 'b']);
  });
});

describe('botonesDeCuenta', () => {
  const todos = { programar: true, aprobar: true, ejecutar: true, configurar: false };
  it('un lector no ve ningún botón, tampoco el del número', () => {
    expect(botonesDeCuenta(cuenta({ estado: 'verificada' }), SIN_PERMISOS_DE_PAGOS)).toEqual({ verificar: false, desactivar: false, verNumero: false, reemplazar: false });
  });
  it('verificar solo aparece en las por verificar y para quien aprueba', () => {
    expect(botonesDeCuenta(cuenta({ estado: 'pendiente' }), todos).verificar).toBe(true);
    expect(botonesDeCuenta(cuenta({ estado: 'verificada' }), todos).verificar).toBe(false);
    expect(botonesDeCuenta(cuenta({ estado: 'pendiente' }), { ...todos, aprobar: false }).verificar).toBe(false);
  });
  it('una inactiva ya no se desactiva, ni se cambia, ni muestra el número', () => {
    expect(botonesDeCuenta(cuenta({ estado: 'inactiva' }), todos)).toEqual({ verificar: false, desactivar: false, verNumero: false, reemplazar: false });
  });
  it('el número lo ve quien paga', () => {
    expect(botonesDeCuenta(cuenta({}), { ...SIN_PERMISOS_DE_PAGOS, ejecutar: true }).verNumero).toBe(true);
    expect(botonesDeCuenta(cuenta({}), { ...SIN_PERMISOS_DE_PAGOS, programar: true }).verNumero).toBe(false);
  });
});

describe('número de cuenta', () => {
  it('Yape y Plin solo con celular; los bancos con cuenta o CCI', () => {
    expect(tiposDeNumeroDe('yape')).toEqual(['celular']);
    expect(tiposDeNumeroDe('bcp')).toEqual(['cuenta', 'cci']);
    expect(tiposDeNumeroDe('otro')).toEqual(['cuenta', 'cci', 'celular']);
  });
  it('al cambiar a Yape el tipo pasa a celular; si el banco admite el tipo, se conserva', () => {
    const f = cuentaDeProveedorEnBlanco();
    expect(conBanco(f, 'yape').tipoNumero).toBe('celular');
    expect(conBanco({ ...f, tipoNumero: 'cci' }, 'interbank').tipoNumero).toBe('cci');
  });
  it('valida longitudes y cifras como el servidor', () => {
    expect(validarNumero('bcp', 'cuenta', '1940 1234 5678 90')).toBeUndefined();
    expect(validarNumero('bcp', 'cuenta', '123')).toMatch(/8 a 20 cifras/);
    expect(validarNumero('bcp', 'cci', '1234567890')).toMatch(/20 cifras/);
    expect(validarNumero('yape', 'celular', '912345678')).toBeUndefined();
    expect(validarNumero('yape', 'celular', '812345678')).toMatch(/empieza con 9/);
    expect(validarNumero('bcp', 'cuenta', '12ab5678')).toMatch(/solo lleva cifras/);
    expect(validarNumero('bcp', 'cuenta', '  ')).toBe('Indica el número.');
    expect(validarNumero('bcp', 'celular', '912345678')).toMatch(/Yape o Plin/);
  });
  it('arma los argumentos con el número sin espacios ni guiones', () => {
    const f = { ...cuentaDeProveedorEnBlanco({ id: 'p1', nombre: 'Papelera' }), numero: '1940-1234 5678-90', titular: ' Papelera SAC ' };
    expect(validarCuentaDeProveedor(f)).toEqual({});
    expect(argumentosDeCuentaDeProveedor(f)).toEqual({ proveedorId: 'p1', banco: 'bcp', tipoNumero: 'cuenta', numero: '19401234567890', titular: 'Papelera SAC', moneda: 'PEN' });
    expect(argumentosDeCuentaDeProveedor({ ...f, reemplazaAId: 'vieja' }).reemplazaAId).toBe('vieja');
  });
  it('sin proveedor ni titular, avisa', () => {
    expect(Object.keys(validarCuentaDeProveedor({ ...cuentaDeProveedorEnBlanco(), numero: '19401234567890' })).sort()).toEqual(['proveedor', 'titular']);
    expect(() => argumentosDeCuentaDeProveedor(cuentaDeProveedorEnBlanco())).toThrow();
  });
  it('etiqueta con últimos cuatro y bloques para copiar', () => {
    expect(etiquetaDeCuenta('bcp', '1234')).toBe('BCP ···1234');
    expect(numeroEnBloques('19401234567890', 'cuenta')).toBe('1940 1234 5678 90');
    expect(numeroEnBloques('912345678', 'celular')).toBe('912 345 678');
  });
  it('explica quién verifica según el modo', () => {
    expect(textoDeVerificacion(false)).toMatch(/otra persona/);
    expect(textoDeVerificacion(true)).toMatch(/un solo usuario/);
  });
});
