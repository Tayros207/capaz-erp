// Los estilos de las hojas: pocos y siempre los mismos, para que todo lo que sale del ERP se vea igual.

/** Posición de cada estilo en `cellXfs`. */
export const ESTILO = {
  titulo: 1, nota: 2, encabezado: 3, texto: 4, entero: 5, soles: 6, fecha: 7, precio: 8,
  totalTexto: 9, totalSoles: 10, totalEntero: 11, seccion: 12, porcentaje: 13,
} as const;

const fuente = (extra: string, color = 'FF1F2933', tamano = 10) => `<font>${extra}<sz val="${tamano}"/><color rgb="${color}"/><name val="Calibri"/><family val="2"/></font>`;
const relleno = (color: string) => `<fill><patternFill patternType="solid"><fgColor rgb="${color}"/><bgColor indexed="64"/></patternFill></fill>`;
const LINEA = '<left style="thin"><color rgb="FFD5DAE1"/></left><right style="thin"><color rgb="FFD5DAE1"/></right><top style="thin"><color rgb="FFD5DAE1"/></top><bottom style="thin"><color rgb="FFD5DAE1"/></bottom>';

function xf(numero: number, letra: number, fondo: number, borde: number, alineacion: string): string {
  return `<xf numFmtId="${numero}" fontId="${letra}" fillId="${fondo}" borderId="${borde}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment ${alineacion}/></xf>`;
}

const ARRIBA = 'vertical="top"';
const CON_SALTO = 'vertical="top" wrapText="1"';
const SOLES = 164;
const FECHA = 165;
const PRECIO = 166;
const PORCENTAJE = 167;

const CELDAS = [
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
  xf(0, 2, 0, 0, 'vertical="center"'), // título
  xf(0, 3, 0, 0, 'vertical="center"'), // nota
  xf(0, 4, 2, 1, 'vertical="center" horizontal="center" wrapText="1"'), // encabezado
  xf(0, 0, 0, 1, CON_SALTO), // texto
  xf(3, 0, 0, 1, ARRIBA), // entero
  xf(SOLES, 0, 0, 1, ARRIBA),
  xf(FECHA, 0, 0, 1, 'vertical="top" horizontal="center"'),
  xf(PRECIO, 0, 0, 1, ARRIBA),
  xf(0, 1, 3, 1, ARRIBA), // total: texto
  xf(SOLES, 1, 3, 1, ARRIBA),
  xf(3, 1, 3, 1, ARRIBA),
  xf(0, 1, 4, 1, 'vertical="center"'), // sección
  xf(PORCENTAJE, 0, 0, 1, ARRIBA),
];

export const XML_DE_ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="4"><numFmt numFmtId="${SOLES}" formatCode="&quot;S/&quot;\\ #,##0.00;[Red]\\-&quot;S/&quot;\\ #,##0.00"/><numFmt numFmtId="${FECHA}" formatCode="dd/mm/yyyy"/><numFmt numFmtId="${PRECIO}" formatCode="&quot;S/&quot;\\ #,##0.00#"/><numFmt numFmtId="${PORCENTAJE}" formatCode="0.0%"/></numFmts>
<fonts count="5">${fuente('')}${fuente('<b/>')}${fuente('<b/>', 'FF1F3A5F', 15)}${fuente('', 'FF5F6B7A')}${fuente('<b/>', 'FFFFFFFF')}</fonts>
<fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${relleno('FF1F3A5F')}${relleno('FFE8EEF6')}${relleno('FFD6E0EE')}</fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${LINEA}<diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${CELDAS.length}">${CELDAS.join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
