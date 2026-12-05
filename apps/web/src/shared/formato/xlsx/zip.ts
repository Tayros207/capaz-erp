// Un .xlsx es un ZIP con archivos XML. Este escritor guarda sin comprimir (método 0): no hace falta ninguna dependencia
// y las hojas del ERP pesan poco.

const TABLA = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(datos: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of datos) c = TABLA[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Fecha fija (1 de enero de 1980): el mismo contenido da siempre el mismo archivo. */
const FECHA_DOS = 0x21;
/** El nombre de cada entrada va en UTF-8. */
const UTF8 = 0x0800;

function bloque(campos: ReadonlyArray<[bytes: 2 | 4, valor: number]>): Uint8Array {
  const salida = new Uint8Array(campos.reduce((n, [b]) => n + b, 0));
  const vista = new DataView(salida.buffer);
  let i = 0;
  for (const [bytes, valor] of campos) {
    if (bytes === 2) vista.setUint16(i, valor, true);
    else vista.setUint32(i, valor, true);
    i += bytes;
  }
  return salida;
}

function unir(partes: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const salida = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of partes) {
    salida.set(p, i);
    i += p.length;
  }
  return salida;
}

export function comprimirEnZip(archivos: ReadonlyArray<{ nombre: string; contenido: string }>): Uint8Array<ArrayBuffer> {
  const codificador = new TextEncoder();
  const locales: Uint8Array[] = [];
  const indice: Uint8Array[] = [];
  let desplazamiento = 0;
  for (const a of archivos) {
    const nombre = codificador.encode(a.nombre);
    const datos = codificador.encode(a.contenido);
    const comun: Array<[2 | 4, number]> = [[2, 20], [2, UTF8], [2, 0], [2, 0], [2, FECHA_DOS], [4, crc32(datos)], [4, datos.length], [4, datos.length], [2, nombre.length], [2, 0]];
    const local = unir([bloque([[4, 0x04034b50], ...comun]), nombre, datos]);
    indice.push(unir([bloque([[4, 0x02014b50], [2, 20], ...comun, [2, 0], [2, 0], [2, 0], [4, 0], [4, desplazamiento]]), nombre]));
    locales.push(local);
    desplazamiento += local.length;
  }
  const directorio = unir(indice);
  const fin = bloque([[4, 0x06054b50], [2, 0], [2, 0], [2, archivos.length], [2, archivos.length], [4, directorio.length], [4, desplazamiento], [2, 0]]);
  return unir([...locales, directorio, fin]);
}
