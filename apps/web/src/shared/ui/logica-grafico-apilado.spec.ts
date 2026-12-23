import { describe, expect, it } from 'vitest';
import { comoSeries, escalaApilada, lecturaDe, rutaDeColumna, siguienteLectura, sinValores, solesDeEje, tramosDe, type SerieApilada } from './logica-grafico-apilado.ts';

const SERIES: SerieApilada[] = [{ nombre: 'Ventas', color: 'a', columna: 0 }, { nombre: 'Sin comprobante', color: 'a', columna: 0, hueca: true }, { nombre: 'Compras', color: 'b', columna: 1 }];

describe('las columnas apiladas', () => {
  it('apila hacia arriba lo positivo y hacia abajo lo negativo, cada columna aparte', () => {
    expect(tramosDe(SERIES, [100, 50, 70], 0)).toEqual([{ serie: 0, desde: 0, hasta: 100 }, { serie: 1, desde: 100, hasta: 150 }]);
    expect(tramosDe(SERIES, [100, 50, 70], 1)).toEqual([{ serie: 2, desde: 0, hasta: 70 }]);
    expect(tramosDe(SERIES, [-30, 50, null], 0)).toEqual([{ serie: 0, desde: 0, hasta: -30 }, { serie: 1, desde: 0, hasta: 50 }]);
    expect(tramosDe(SERIES, [0, null, 0], 0)).toEqual([]);
  });

  it('la escala cubre la suma de la columna, no la parte más grande', () => {
    expect(escalaApilada(SERIES, [{ corto: 'dic', nombre: 'diciembre', valores: [100, 90, 70] }]).max).toBeGreaterThanOrEqual(190);
  });

  it('lo que no se sabe no es cero: ni en la tabla ni en la lectura', () => {
    const c = { corto: 'dic', nombre: 'diciembre', valores: [100, null, 0] };
    expect(comoSeries(SERIES, [c]).map((s) => s.puntos.length)).toEqual([1, 0, 1]);
    expect(lecturaDe(SERIES, c, String)).toBe('diciembre: Ventas 100 · Sin comprobante sin dato · Compras 0');
    expect(sinValores([{ ...c, valores: [null, null] }])).toBe(true);
    expect(sinValores([c])).toBe(false);
  });

  it('la punta redondeada nunca es más grande que la barra', () => {
    expect(rutaDeColumna(0, 10, 100, 98, 4)).toBe('M0 100V100Q0 98 2 98H8Q10 98 10 100V100Z');
  });
});

it('los soles del eje se acortan', () => {
  expect([0, 950, 150_000, 1_250_000, 250_000_000].map(solesDeEje)).toEqual(['0', '9.5', '1,500', '12.5 mil', '2.5 M']);
});

it('las flechas mueven la lectura sin salirse', () => {
  expect([siguienteLectura('ArrowRight', 2, 3), siguienteLectura('ArrowLeft', 2, 3), siguienteLectura('Home', 2, 3), siguienteLectura('End', 0, 3), siguienteLectura('a', 0, 3)]).toEqual([2, 1, 0, 2, null]);
});
