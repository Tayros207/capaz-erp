import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { levantarApp, type AppDePruebas } from '../../../pruebas/app-de-pruebas.js';
import { asegurarClaveDeCifrado } from '../../../pruebas/clave-de-cifrado.js';
import { armar, cajaDe } from './pruebas-de-lotes.js';
import { aprobar, crearEquipo, cuentaVerificada, programar, proveedorDe, type Equipo } from './pruebas-de-pagos.js';
import { confirmando, datosDe, diaMas } from './pruebas-de-registro.js';

// El CSV del lote para el banco: ordenado por banco, con comillas y comas bien escapadas y protegido de la inyección de fórmulas.

let app: AppDePruebas;
let E: Equipo;

beforeAll(async () => {
  asegurarClaveDeCifrado();
  app = await levantarApp({ alta: 'abierta' });
  E = await crearEquipo(app, 'Lotes CSV');
  await cajaDe(E.dueno);
});
afterAll(async () => {
  await app.cerrar();
});

/** Un pago aprobado a un proveedor nuevo con la cuenta indicada. */
async function pagoA(nombre: string, cuenta: Record<string, unknown>, concepto: string, monto: number): Promise<{ id: string; proveedorId: string }> {
  const proveedorId = await proveedorDe(E.dueno, nombre);
  const cuentaId = await cuentaVerificada(E.dueno, E.beto, proveedorId, cuenta);
  const { pago } = await programar(E.dueno, { proveedorId, concepto, montoCentimos: monto, venceEn: diaMas(5), cuentaDestinoId: cuentaId });
  const r = await aprobar(E.beto, [pago.id]);
  expect(r.omitidos).toEqual([]);
  return { id: pago.id, proveedorId };
}

describe('el CSV del lote', () => {
  it('escapa comillas y comas, neutraliza las fórmulas y va ordenado por banco', async () => {
    const ids = [
      (await pagoA('Papelera "Lima", SAC', { banco: 'yape', tipoNumero: 'celular', numero: '987654321', titular: 'Ana "la papelera" Díaz' }, 'Resmas, hojas y sobres', 12_345)).id,
      (await pagoA('=HYPERLINK("http://malo.pe","clic")', { banco: 'bcp', tipoNumero: 'cuenta', numero: '19412345670123', titular: '+Titular peligroso' }, '@concepto raro', 20_000)).id,
      (await pagoA('-Tinta Perú', { banco: 'bbva', tipoNumero: 'cci', numero: '01123456789012345678', titular: 'Tinta Perú SAC' }, 'Tinta negra\ny cian', 30_050)).id,
      (await pagoA('Zeta Insumos', { banco: 'bcp', tipoNumero: 'cuenta', numero: '19498765432109', titular: 'Zeta SAC' }, 'Cartulina', 1_000)).id,
    ];
    const { lote } = await armar(E.carla, ids);
    const exp = (await confirmando(E.carla, 'lote_exportar', { id: lote.id })).respuesta.cuerpo.datos;
    const csv: string = exp.archivo.contenido;

    // Comillas y comas: la celda va entre comillas con las comillas internas duplicadas.
    expect(csv).toContain('"Papelera ""Lima"", SAC"');
    expect(csv).toContain('"Ana ""la papelera"" Díaz"');
    expect(csv).toContain('"Resmas, hojas y sobres"');
    expect(csv).toContain('"Tinta negra\ny cian"');
    // Fórmulas: lo que empieza con = + - @ lleva una comilla simple delante y ninguna celda queda empezando con esos signos.
    expect(csv).toContain(`"'=HYPERLINK(""http://malo.pe"",""clic"")"`);
    expect(csv).toContain("'+Titular peligroso");
    expect(csv).toContain("'@concepto raro");
    expect(csv).toContain("'-Tinta Perú");
    for (const celda of csv.split('\r\n').flatMap((l) => l.split(','))) expect(celda.replace(/^"/, '')).not.toMatch(/^[=+@]/);
    // Orden por banco: BBVA, BCP (Zeta después de la del =HYPERLINK por nombre), Yape.
    const bancos = csv.trim().split('\r\n').slice(1).map((l) => l.match(/,(BBVA|BCP|Yape),/)![1]);
    expect(bancos).toEqual(['BBVA', 'BCP', 'BCP', 'Yape']);
    expect(exp.imprimible.filas.map((f: any) => f.nombreDeBanco)).toEqual(['BBVA', 'BCP', 'BCP', 'Yape']);
    // Montos exactos, sin decimales flotantes.
    expect(csv).toContain(',300.50,PEN,');
    expect(csv).toContain(',123.45,PEN,');
    expect(csv).toContain(',10.00,PEN,');
    expect(exp.imprimible.totalCentimos).toBe(63_395);
    expect(exp.imprimible.porBanco.map((b: any) => [b.banco, b.cantidad, b.totalCentimos])).toEqual([['bbva', 1, 30_050], ['bcp', 2, 21_000], ['yape', 1, 12_345]]);
    // El nombre del archivo es el código del lote.
    expect(exp.archivo.nombre).toBe(`${lote.codigo.toLowerCase()}.csv`);
    expect(await datosDe(E.lector, 'lote_ver', { id: lote.id })).toMatchObject({ lote: { estado: 'exportado' } });
  });
});
