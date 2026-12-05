import type { EntidadDeIntercambio } from '@capaz/shared';
import type { ColumnaDeHoja, Hoja, ValorDeCelda } from '../../shared/formato/xlsx/libro.ts';
import { leerCsvPropio } from '../../shared/formato/xlsx/leer-csv.ts';
import { notasDeHoja } from '../../shared/formato/xlsx/notas.ts';

// La hoja de clientes o productos para leer en Excel, a partir del CSV de la exportación. Para volver a importar se usa
// el CSV.

type Columna = ColumnaDeHoja & { de: string; convertir?: (v: string) => ValorDeCelda };

const mayuscula = (v: string): string => v.charAt(0).toUpperCase() + v.slice(1);
const DOCUMENTOS: Record<string, string> = { dni: 'DNI', ruc: 'RUC', ce: 'Carné de extranjería' };
/** «25.00» (soles) → 25000 milésimas. */
const milesimas = (v: string): ValorDeCelda => (v === '' ? null : Math.round(Number(v) * 1000));

const COLUMNAS: Record<EntidadDeIntercambio, readonly Columna[]> = {
  clientes: [
    { de: 'nombre', titulo: 'Nombre o razón social', tipo: 'texto', ancho: 36 },
    { de: 'tipo', titulo: 'Tipo', tipo: 'texto', ancho: 12, convertir: mayuscula },
    { de: 'clase', titulo: 'Clase', tipo: 'texto', ancho: 11, convertir: mayuscula },
    { de: 'tipo de documento', titulo: 'Documento', tipo: 'texto', ancho: 12, convertir: (v) => DOCUMENTOS[v] ?? mayuscula(v) },
    { de: 'numero de documento', titulo: 'Número', tipo: 'texto', ancho: 15 },
    { de: 'telefono', titulo: 'Teléfono', tipo: 'texto', ancho: 15 },
    { de: 'correo', titulo: 'Correo', tipo: 'texto', ancho: 28 },
    { de: 'direccion', titulo: 'Dirección', tipo: 'texto', ancho: 34 },
    { de: 'notas', titulo: 'Notas', tipo: 'texto', ancho: 34 },
  ],
  productos: [
    { de: 'codigo', titulo: 'Código', tipo: 'texto', ancho: 14 },
    { de: 'nombre', titulo: 'Nombre', tipo: 'texto', ancho: 44 },
    { de: 'tipo', titulo: 'Tipo', tipo: 'texto', ancho: 11, convertir: mayuscula },
    { de: 'unidad', titulo: 'Unidad', tipo: 'texto', ancho: 12 },
    { de: 'precio', titulo: 'Precio', tipo: 'precio', ancho: 15, convertir: milesimas },
    { de: 'afecto a igv', titulo: 'Afecto a IGV', tipo: 'texto', ancho: 13, convertir: (v) => (v === 'si' ? 'Sí' : 'No') },
    { de: 'descripcion', titulo: 'Descripción', tipo: 'texto', ancho: 46 },
  ],
};

export const TITULO: Record<EntidadDeIntercambio, string> = { clientes: 'Clientes y proveedores', productos: 'Productos y servicios' };

export function hojasDeExportacion(entidad: EntidadDeIntercambio, csv: string, empresa: string, ahora: Date = new Date()): Hoja[] {
  const [encabezado = [], ...registros] = leerCsvPropio(csv, ',');
  const columnas = COLUMNAS[entidad];
  const filas = registros.map((r) => columnas.map((c) => {
    const valor = r[encabezado.indexOf(c.de)] ?? '';
    return c.convertir ? c.convertir(valor) : valor;
  }));
  return [{
    nombre: entidad === 'clientes' ? 'Clientes' : 'Productos',
    titulo: TITULO[entidad],
    notas: notasDeHoja(empresa, `${filas.length.toLocaleString('es-PE')} registros`, ahora),
    columnas,
    filas,
  }];
}
