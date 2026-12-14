import { describe, expect, it } from 'vitest';
import {
  accionDeAtajo,
  argumentosCorregidos,
  clavesCorregidas,
  cuentaDeLaPropuesta,
  etiquetaDeCampo,
  filasDeArgumentos,
  esIdDePersona,
  filasParaLeer,
  referenciaLegible,
  formularioDeCorreccion,
  hayCambios,
  mensajeDeRechazoAlAprobar,
  etiquetaDeArgumento,
  medidaDeArgumento,
  titularDeHerramienta,
  valorDeArgumento,
  validarMotivo,
  valorLegible,
} from './logica.ts';

describe('textos legibles', () => {
  it('titula la herramienta', () => {
    expect(titularDeHerramienta('clientes_crear')).toBe('Crear · clientes');
    expect(titularDeHerramienta('ordenes_de_trabajo_anular')).toBe('Anular · ordenes de trabajo');
    expect(titularDeHerramienta('ping')).toBe('Ping');
  });
  it('etiqueta campos', () => {
    expect(etiquetaDeCampo('nombre_comercial')).toBe('Nombre comercial');
    expect(etiquetaDeCampo('nombreComercial')).toBe('Nombre comercial');
  });
  it('muestra valores', () => {
    expect(valorLegible(null)).toBe('—');
    expect(valorLegible(true)).toBe('Sí');
    expect(valorLegible(['a', 'b'])).toBe('a, b');
    expect(valorLegible(12)).toBe('12');
  });
  it('lista los argumentos y tolera lo que no es objeto', () => {
    expect(filasDeArgumentos({ telefono: '999', activo: false })).toEqual([
      { clave: 'telefono', etiqueta: 'Telefono', valor: '999' },
      { clave: 'activo', etiqueta: 'Activo', valor: 'No' },
    ]);
    expect(filasDeArgumentos(null)).toEqual([]);
    expect(filasDeArgumentos([1])).toEqual([]);
  });
});

describe('corrección de argumentos', () => {
  const original = { nombre: 'Ana', edad: 30, activo: true, extra: { a: 1 }, notas: null };
  it('marca lo corregido', () => {
    expect([...clavesCorregidas({ ...original, nombre: 'Ana P.' }, original)]).toEqual(['nombre']);
  });
  it('devuelve cada campo a su tipo', () => {
    const f = { ...formularioDeCorreccion(original), edad: '31,5', activo: 'no', extra: '{"a":2}' };
    expect(argumentosCorregidos(original, f)).toEqual({ ok: true, args: { nombre: 'Ana', edad: 31.5, activo: false, extra: { a: 2 }, notas: null } });
  });
  it('informa los errores por campo', () => {
    const r = argumentosCorregidos(original, { ...formularioDeCorreccion(original), edad: 'abc', extra: '{' , activo: 'quizá' });
    expect(r).toEqual({ ok: false, errores: { edad: 'Escribe un número.', extra: 'El formato no es válido.', activo: 'Escribe Sí o No.' } });
  });
  it('un campo vaciado pasa a vacío o null', () => {
    const r = argumentosCorregidos(original, { ...formularioDeCorreccion(original), nombre: '', edad: '' });
    expect(r).toEqual({ ok: true, args: { nombre: '', edad: null, activo: true, extra: { a: 1 }, notas: null } });
  });
  it('detecta si hay cambios', () => {
    expect(hayCambios(original, formularioDeCorreccion(original))).toBe(false);
    expect(hayCambios(original, { ...formularioDeCorreccion(original), nombre: 'Luis' })).toBe(true);
  });
});

describe('descarte y atajos', () => {
  it('exige motivo', () => {
    expect(validarMotivo('  ')).toMatch(/Indica/);
    expect(validarMotivo('duplicado')).toBeUndefined();
    expect(validarMotivo('x'.repeat(501))).toMatch(/500/);
  });
  it('A aprueba y C corrige, salvo al escribir o con modificadores', () => {
    expect(accionDeAtajo({ key: 'a', escribiendo: false })).toBe('aprobar');
    expect(accionDeAtajo({ key: 'C', escribiendo: false })).toBe('corregir');
    expect(accionDeAtajo({ key: 'a', escribiendo: true })).toBeNull();
    expect(accionDeAtajo({ key: 'a', ctrlKey: true, escribiendo: false })).toBeNull();
    expect(accionDeAtajo({ key: 'x', escribiendo: false })).toBeNull();
  });
});

describe('rechazos al aprobar', () => {
  it('explica cada caso', () => {
    expect(mensajeDeRechazoAlAprobar('sin_permiso', '')).toMatch(/sigue pendiente/i);
    expect(mensajeDeRechazoAlAprobar('confirmacion_solo_ui', '')).toMatch(/desde la pantalla/);
    expect(mensajeDeRechazoAlAprobar('confirmacion_vencida', '')).toMatch(/crítica/);
    expect(mensajeDeRechazoAlAprobar('otro', 'Texto del servidor')).toBe('Texto del servidor');
  });
});

describe('dinero y cantidades en los argumentos', () => {
  const deuda = { clienteId: 'c1', totalCentimos: 150000, cantidadMilesimas: 12500, notas: 'x' };
  it('reconoce la medida por el nombre', () => {
    expect(medidaDeArgumento('totalCentimos')).toBe('centimos');
    expect(medidaDeArgumento('cantidadMilesimas')).toBe('milesimas');
    expect(medidaDeArgumento('total')).toBeNull();
    expect(etiquetaDeArgumento('totalCentimos')).toBe('Total');
    expect(etiquetaDeArgumento('precioUnitarioMilesimas')).toBe('Precio unitario');
  });
  it('muestra soles y tres decimales', () => {
    expect(valorDeArgumento('totalCentimos', 150000)).toBe('S/ 1,500.00');
    expect(valorDeArgumento('cantidadMilesimas', 12500)).toBe('12.500');
    expect(valorDeArgumento('cantidadMilesimas', 1234567)).toBe('1,234.567');
    expect(filasDeArgumentos(deuda)).toContainEqual({ clave: 'totalCentimos', etiqueta: 'Total', valor: 'S/ 1,500.00' });
  });
  it('edita en soles y vuelve a céntimos', () => {
    const f = formularioDeCorreccion(deuda);
    expect(f.totalCentimos).toBe('1,500.00');
    expect(f.cantidadMilesimas).toBe('12.500');
    expect(hayCambios(deuda, f)).toBe(false);
    const r = argumentosCorregidos(deuda, { ...f, totalCentimos: 'S/ 150.50', cantidadMilesimas: '3.5555' });
    expect(r.ok).toBe(false);
    expect(argumentosCorregidos(deuda, { ...f, totalCentimos: 'S/ 150.50', cantidadMilesimas: '3.5' })).toEqual({
      ok: true,
      args: { clienteId: 'c1', totalCentimos: 15050, cantidadMilesimas: 3500, notas: 'x' },
    });
    expect(argumentosCorregidos(deuda, { ...f, totalCentimos: '1.234' })).toEqual({ ok: false, errores: { totalCentimos: expect.any(String) } });
  });
});

describe('pedido: líneas y etiquetas', () => {
  const tarjetas = { descripcion: 'tarjetas', unidad: 'unidad', cantidadMilesimas: 500000, precioUnitarioMilesimas: 365 };
  const entero = { descripcion: 'millar de volantes', unidad: 'unidad', cantidadMilesimas: 1000, precioUnitarioMilesimas: 240000 };
  it('muestra las líneas una por renglón', () => {
    expect(valorDeArgumento('lineas', [tarjetas, entero])).toBe('tarjetas — 500 unidad × S/ 0.365 = S/ 182.50\nmillar de volantes — 1 unidad × S/ 240.00 = S/ 240.00');
    expect(valorDeArgumento('lineas', [])).toBe('—');
  });
  it('etiqueta los campos del pedido', () => {
    expect(etiquetaDeArgumento('clienteId')).toBe('Cliente');
    expect(etiquetaDeArgumento('lineas')).toBe('Líneas');
    expect(etiquetaDeArgumento('entregaEl')).toBe('Entrega');
  });
});

describe('lo que se lee antes de aprobar', () => {
  it('no enseña códigos internos ni cómo se capturó, y pone tildes y mayúsculas', () => {
    const filas = filasParaLeer({ tipo: 'egreso', origen: 'teclado', categoriaId: '01a1e543-ca4b-7a46-9df8-73847e4d4426', descripcion: 'Luz', montoCentimos: 18000 });
    expect(filas.map((f) => [f.etiqueta, f.valor])).toEqual([['Tipo', 'Egreso'], ['Descripción', 'Luz'], ['Monto', 'S/ 180.00']]);
  });

  it('pone primero a quién se le cobra, con su nombre, y no dice de dónde vino el dato', () => {
    const id = '01a1e543-ca4b-7a46-9df8-73847e4d4426';
    const filas = filasParaLeer({ concepto: 'Pedido PED-2026-000001', tipo: 'por_cobrar', venceEn: '2026-11-25', origenId: id, origenTipo: 'pedido', contactoId: id, totalCentimos: 18000 });
    expect(filas.map((f) => [f.etiqueta, f.valor])).toEqual([['Cliente', id], ['Concepto', 'Pedido PED-2026-000001'], ['Tipo', 'Por cobrar'], ['Vence', '25/11/2026'], ['Total', 'S/ 180.00']]);
    expect(esIdDePersona(filas[0]!)).toBe(true);
    expect(filasParaLeer({ tipo: 'por_pagar', contactoId: id })[0]?.etiqueta).toBe('Proveedor');
  });

  it('sabe de qué cuenta habla una propuesta de abono', () => {
    const id = '01a1e543-ca4b-7a46-9df8-73847e4d4426';
    expect(cuentaDeLaPropuesta('deuda_abonar', { id, montoCentimos: 12000 })).toBe(id);
    expect(cuentaDeLaPropuesta('pedido_editar', { id })).toBeNull();
    expect(cuentaDeLaPropuesta('deuda_crear', { contactoId: id })).toBeNull();
  });

  it('calla la referencia interna del origen y deja la que se entiende', () => {
    expect(referenciaLegible('pedido:01a1e543-ca4b-7a46-9df8-73847e4d4426')).toBeNull();
    expect(referenciaLegible('orden:01a1e543-ca4b-7a46-9df8-73847e4d4426:adelanto')).toBeNull();
    expect(referenciaLegible('Audio del 3 de mayo')).toBe('Audio del 3 de mayo');
  });

  it('conserva el cliente, que la pantalla muestra con su nombre', () => {
    expect(filasParaLeer({ clienteId: '01a1e543-ca4b-7a46-9df8-73847e4d4426' }).map((f) => f.clave)).toEqual(['clienteId']);
  });
});

describe('cambio en otra plataforma', () => {
  it('tiene un titular que se entiende', () => {
    expect(titularDeHerramienta('mcp_ejecutar')).toBe('Cambio en otra plataforma');
  });
});
