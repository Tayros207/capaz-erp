import { describe, expect, it } from 'vitest';
import type { PedidoCompletoDto } from '@capaz/shared';
import { textoDeUnitario } from '../../shared/formato/precio-total.ts';
import { argumentosDeCorreccion, formularioDeCorreccion, hayCambios, vistaPrevia } from './correccion.ts';
import { copiaDe } from './copia-de-pedido.ts';
import { filasDelDocumento } from './documentos.ts';
import { cambiarCantidad, cambiarImporte, cambiarPrecio, importeMostrado } from './logica-filas.ts';
import { argumentosDeCreacion, argumentosDeEdicion, formularioDesde, lineaVacia, totalesDe, FORMULARIO_VACIO } from './logica.ts';

const escrita = () => cambiarImporte({ ...lineaVacia('a'), descripcion: 'Volantes', cantidadMilesimas: 850_000 }, 7_000);
const guardada = { id: '0192f0c4-7b1e-7000-8000-000000000001', posicion: 0, productoId: null, descripcion: 'Volantes', unidad: 'unidad', cantidadMilesimas: 850_000, precioUnitarioMilesimas: 82, afectoIgv: false, importeCentimos: 7_000, material: null, medida: null, colores: null, acabado: null };
const pedido = { id: 'p', version: 1, estado: 'confirmado', clienteId: 'c', clienteNombre: 'Ana', fecha: '2026-11-01', entregaEl: null, responsableId: null, notas: null, igvPorcentaje: 0, totalCentimos: 7_000, detalle: [guardada] } as unknown as PedidoCompletoDto;

describe('850 unidades a S/ 70.00', () => {
  it('la fila, el total y lo que se envía dicen S/ 70.00', () => {
    const l = escrita();
    expect(l.precioUnitarioMilesimas).toBe(82);
    expect(importeMostrado(l)).toBe(7_000);
    expect(totalesDe([l], 0)?.totalCentimos).toBe(7_000);
    expect(argumentosDeCreacion({ ...FORMULARIO_VACIO, lineas: [l] }).lineas?.[0]).toMatchObject({ precioUnitarioMilesimas: 82, importeCentimos: 7_000 });
  });
  it('escribir el precio vuelve a cantidad × precio y no envía importe', () => {
    const l = cambiarPrecio(escrita(), 82);
    expect(importeMostrado(l)).toBe(6_970);
    expect(argumentosDeCreacion({ ...FORMULARIO_VACIO, lineas: [l] }).lineas?.[0]).not.toHaveProperty('importeCentimos');
  });
  it('reabrir o repetir el pedido conserva el importe y no inventa cambios', () => {
    expect(totalesDe(formularioDesde(pedido).lineas, 0)?.totalCentimos).toBe(7_000);
    expect(totalesDe(copiaDe(pedido).lineas, 0)?.totalCentimos).toBe(7_000);
    expect(argumentosDeEdicion(pedido, formularioDesde(pedido))).toBeNull();
    expect(hayCambios(pedido, formularioDeCorreccion(pedido))).toBe(false);
  });
  it('en una línea guardada, cambiar la cantidad conserva el unitario; volver a la guardada recupera el importe', () => {
    const l = formularioDesde(pedido).lineas[0]!;
    const doble = cambiarCantidad(l, 1_700_000);
    expect(doble.precioUnitarioMilesimas).toBe(82);
    expect(importeMostrado(doble)).toBe(13_940);
    expect(importeMostrado(cambiarCantidad(doble, 850_000))).toBe(7_000);
  });
  it('pasar de 70.00 a 70.10 con el mismo unitario es un cambio y se ve', () => {
    const base = formularioDeCorreccion(pedido);
    const f = { ...base, motivo: 'precio_acordado' as const, lineas: [cambiarImporte(base.lineas[0]!, 7_010)] };
    expect(hayCambios(pedido, f)).toBe(true);
    expect(argumentosDeCorreccion(pedido, f).lineas?.[0]).toMatchObject({ precioUnitarioMilesimas: 82, importeCentimos: 7_010 });
    const fila = vistaPrevia(pedido, f, null).filas[0]!;
    expect(fila.antes).toContain('S/ 70.00');
    expect(fila.despues).toContain('S/ 70.10');
  });
  it('quitar el importe escrito (volver a multiplicar) se envía de forma explícita', () => {
    const base = formularioDeCorreccion(pedido);
    const f = { ...base, motivo: 'precio_acordado' as const, lineas: [cambiarPrecio(base.lineas[0]!, 82)] };
    expect(argumentosDeCorreccion(pedido, f).lineas?.[0]).toMatchObject({ importeCentimos: 6_970 });
  });
  it('el documento imprime un unitario que multiplicado da el importe', () => {
    expect(filasDelDocumento(pedido.detalle, true)[0]).toMatchObject({ precio: 'S/ 0.08235', importe: 'S/ 70.00' });
    expect(textoDeUnitario(850_000, 82, 6_970)).toBe('0.082');
    expect(textoDeUnitario(15_000, 66_667, 100_000)).toBe('66.6667');
  });
});
