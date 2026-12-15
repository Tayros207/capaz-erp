import { describe, expect, it } from 'vitest';
import { calcularVentaSchema } from '@capaz/shared';
import { ventaCalcular } from './venta-calcular.js';

const entrada = (o: Record<string, unknown> = {}) => calcularVentaSchema.parse({
  lineas: [
    { descripcion: 'Tarjetas', unidad: 'millar', cantidadMilesimas: 2000, precioUnitarioMilesimas: 65_000 },
    { descripcion: 'Sello', cantidadMilesimas: 1000, precioUnitarioMilesimas: 25_000 },
  ],
  ...o,
});
const correr = (args: ReturnType<typeof entrada>) => ventaCalcular.ejecutar(args, {} as never, {} as never);

describe('venta_calcular', () => {
  it('suma las líneas con la misma cuenta del servidor: 2 millares a S/ 65 y 1 sello a S/ 25 son S/ 155', async () => {
    const r = await correr(entrada());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.datos).toMatchObject({ totalCentimos: 15_500, lineas: [{ subtotalCentimos: 13_000 }, { subtotalCentimos: 2_500, unidad: 'unidad' }], recibidoCentimos: null, vueltoCentimos: null, faltaCentimos: null });
  });

  it('con lo que paga el cliente da el vuelto', async () => {
    const r = await correr(entrada({ recibidoCentimos: 20_000 }));
    if (r.ok) expect(r.datos).toMatchObject({ vueltoCentimos: 4_500, faltaCentimos: 0 });
  });

  it('si paga de menos dice cuánto falta y no devuelve nada', async () => {
    const r = await correr(entrada({ recibidoCentimos: 10_000 }));
    if (r.ok) expect(r.datos).toMatchObject({ vueltoCentimos: 0, faltaCentimos: 5_500 });
  });

  it('paga justo: ni vuelto ni falta', async () => {
    const r = await correr(entrada({ recibidoCentimos: 15_500 }));
    if (r.ok) expect(r.datos).toMatchObject({ vueltoCentimos: 0, faltaCentimos: 0 });
  });

  it('exige al menos un producto y no admite céntimos con decimales', () => {
    expect(calcularVentaSchema.safeParse({ lineas: [] }).success).toBe(false);
    expect(calcularVentaSchema.safeParse({ lineas: entrada().lineas, recibidoCentimos: 10.5 }).success).toBe(false);
  });

  it('solo lee: es una consulta y no pide escritura en el módulo', () => {
    expect(ventaCalcular.criticidad).toBe('lectura');
    expect(ventaCalcular.permiso).toBe('registro:ver');
  });
});
