import { XML_DE_ESTILOS } from './estilos.ts';
import { escaparXml, filaDeEncabezado, letraDeColumna, xmlDeHoja, type Hoja } from './hoja.ts';
import { comprimirEnZip } from './zip.ts';

export type { ColumnaDeHoja, FilaDeHoja, Hoja, TipoDeColumna, ValorDeCelda } from './hoja.ts';

// Un libro de Excel (.xlsx) con varias hojas.

const CABECERA = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const PAQUETE = 'http://schemas.openxmlformats.org/package/2006';
const OFICINA = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const TIPO = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
export const MIME_XLSX = `${TIPO}.sheet`;

/** Nombre de pestaña válido: sin `[]:*?/\`, hasta 31 caracteres. */
export const nombreDeHoja = (n: string): string => n.replace(/[[\]:*?/\\]/g, ' ').trim().slice(0, 31) || 'Hoja';

function tiposDeContenido(n: number): string {
  const hojas = Array.from({ length: n }, (_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${TIPO}.worksheet+xml"/>`).join('');
  return `${CABECERA}<Types xmlns="${PAQUETE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TIPO}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TIPO}.styles+xml"/>${hojas}</Types>`;
}

const relaciones = (lista: ReadonlyArray<[id: string, tipo: string, destino: string]>): string =>
  `${CABECERA}<Relationships xmlns="${PAQUETE}/relationships">${lista.map(([id, tipo, destino]) => `<Relationship Id="${id}" Type="${OFICINA}/${tipo}" Target="${destino}"/>`).join('')}</Relationships>`;

/** El filtro de cada hoja y la fila de encabezado, que se repite en cada página impresa. */
function nombresDefinidos(hojas: readonly Hoja[]): string {
  return hojas
    .map((h, i) => {
      const enc = filaDeEncabezado(h);
      const pestana = `'${escaparXml(nombreDeHoja(h.nombre).replaceAll("'", "''"))}'`;
      const filtro = !h.sinFiltro && h.filas.length > 0
        ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${pestana}!$A$${enc}:$${letraDeColumna(h.columnas.length - 1)}$${enc + h.filas.length}</definedName>`
        : '';
      return `${filtro}<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${pestana}!$${enc}:$${enc}</definedName>`;
    })
    .join('');
}

function xmlDelLibro(hojas: readonly Hoja[]): string {
  const pestanas = hojas.map((h, i) => `<sheet name="${escaparXml(nombreDeHoja(h.nombre))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('');
  return `${CABECERA}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${OFICINA}"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${pestanas}</sheets><definedNames>${nombresDefinidos(hojas)}</definedNames></workbook>`;
}

export function crearLibro(hojas: readonly Hoja[]): Uint8Array<ArrayBuffer> {
  const deHojas = hojas.map((_, i): [string, string, string] => [`rId${i + 1}`, 'worksheet', `worksheets/sheet${i + 1}.xml`]);
  return comprimirEnZip([
    { nombre: '[Content_Types].xml', contenido: tiposDeContenido(hojas.length) },
    { nombre: '_rels/.rels', contenido: relaciones([['rId1', 'officeDocument', 'xl/workbook.xml']]) },
    { nombre: 'xl/workbook.xml', contenido: xmlDelLibro(hojas) },
    { nombre: 'xl/_rels/workbook.xml.rels', contenido: relaciones([...deHojas, [`rId${hojas.length + 1}`, 'styles', 'styles.xml']]) },
    { nombre: 'xl/styles.xml', contenido: XML_DE_ESTILOS },
    ...hojas.map((h, i) => ({ nombre: `xl/worksheets/sheet${i + 1}.xml`, contenido: xmlDeHoja(h) })),
  ]);
}

export function descargarLibro(nombre: string, hojas: readonly Hoja[]): void {
  const url = URL.createObjectURL(new Blob([crearLibro(hojas)], { type: MIME_XLSX }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
