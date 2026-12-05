// Lee el CSV que escribe el propio ERP (comillas dobladas, `\r\n`, BOM) para convertirlo en hoja de Excel. No es un
// lector para archivos de terceros: esos los valida el servidor al importar.

export function leerCsvPropio(texto: string, separador: ',' | ';' = ','): string[][] {
  const limpio = texto.replace(/^﻿/, '');
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = '';
  let entre = false;
  for (let i = 0; i < limpio.length; i++) {
    const c = limpio[i]!;
    if (entre) {
      if (c !== '"') campo += c;
      else if (limpio[i + 1] === '"') { campo += '"'; i++; } else entre = false;
    } else if (c === '"') entre = true;
    else if (c === separador) { fila.push(campo); campo = ''; }
    else if (c === '\n') { filas.push([...fila, campo]); fila = []; campo = ''; }
    else if (c !== '\r') campo += c;
  }
  if (campo !== '' || fila.length > 0) filas.push([...fila, campo]);
  // En Excel el texto nunca es fórmula: se quita el apóstrofo que el CSV pone para protegerlo.
  return filas.map((f) => f.map((v) => v.replace(/^'(?=[=+\-@\t\r])/, '')));
}
