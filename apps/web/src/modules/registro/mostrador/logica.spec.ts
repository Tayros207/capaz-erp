import { describe, expect, it } from 'vitest';
import type { ProductoDto } from '@capaz/shared';
import { argumentosDeFiado, conceptoDeFiado, venceSegun } from './fiado.ts';
import { agregar, argumentosDeVenta, cambiarCantidad, cuentaDelCarrito, montosSugeridos, vueltoDe } from './logica.ts';

const producto = (id: string, nombre: string, precioUnitarioMilesimas: number) => ({ id, nombre, unidad: 'unidad', precioUnitarioMilesimas }) as ProductoDto;
const copia = producto('p1', 'Copia A4', 100); // S/ 0.10
const volante = producto('p2', 'Volantes millar', 120_000); // S/ 120.00

describe('carrito del mostrador', () => {
  it('tocar dos veces un producto suma, no repite', () => {
    const c = agregar(agregar([], copia, 'a'), copia, 'b');
    expect(c).toHaveLength(1);
    expect(c[0]!.cantidadMilesimas).toBe(2000);
  });

  it('calcula el total como el servidor y quita la línea al llegar a cero', () => {
    const c = agregar(agregar([], copia, 'a'), volante, 'b');
    expect(cuentaDelCarrito(c).totalCentimos).toBe(12_010);
    expect(cambiarCantidad(c, 'a', 0).map((l) => l.productoId)).toEqual(['p2']);
  });

  it('dice el vuelto y propone billetes mayores que el total', () => {
    expect([vueltoDe(1250, 2000), vueltoDe(1250, 1000)]).toEqual([750, -250]);
    expect(montosSugeridos(1250)).toEqual([1250, 2000, 5000, 10_000]);
    expect(montosSugeridos(88_090)).toEqual([88_090, 89_000, 90_000, 100_000]);
  });

  it('arma un ingreso con sus líneas y solo lo que se eligió', () => {
    const a = argumentosDeVenta(agregar([], volante, 'a'), 'yape', undefined, 'c9');
    expect(a).toMatchObject({ tipo: 'ingreso', montoCentimos: 12_000, medioDePago: 'yape', contactoId: 'c9' });
    expect(a).not.toHaveProperty('cuentaId');
    expect(a.lineas?.[0]).not.toHaveProperty('clave');
  });
});

describe('vender fiado', () => {
  const carrito = agregar(agregar([], volante, 'a'), copia, 'b');
  const base = { contactoId: 'c9', medioDePago: 'yape' as const, cuentaId: 'cta', venceEn: '2026-12-08' };

  it('sin dejar nada es solo una deuda por cobrar, con lo que se llevó escrito', () => {
    const p = argumentosDeFiado(carrito, { ...base, aCuentaCentimos: 0 });
    expect(p.herramienta).toBe('deuda_crear');
    expect(p.args).toMatchObject({ tipo: 'por_cobrar', contactoId: 'c9', totalCentimos: 12_010, venceEn: '2026-12-08', concepto: 'Mostrador: 1 × Volantes millar, 1 × Copia A4' });
    expect(p.args.notas?.split('\n')).toHaveLength(2);
    expect(p.args).not.toHaveProperty('cuentaId');
  });

  it('si deja algo a cuenta, ese dinero entra con su medio y su cuenta', () => {
    const p = argumentosDeFiado(carrito, { ...base, aCuentaCentimos: 5000 });
    expect(p.herramienta).toBe('deuda_crear_con_adelanto');
    expect(p.args).toMatchObject({ adelantoCentimos: 5000, medioDePago: 'yape', cuentaId: 'cta' });
  });

  it('el concepto no pasa de 200 letras y el plazo se cuenta desde hoy', () => {
    const largo = Array.from({ length: 30 }, (_, i) => producto(`x${i}`, `Producto de nombre largo ${i}`, 100)).reduce((c, p) => agregar(c, p, p.id), [] as ReturnType<typeof agregar>);
    expect(conceptoDeFiado(largo)).toHaveLength(200);
    expect([venceSegun('7', '2026-12-28'), venceSegun('sin', '2026-12-28')]).toEqual(['2027-01-04', null]);
  });
});
