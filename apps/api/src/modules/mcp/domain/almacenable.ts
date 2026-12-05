import { definicionManejable, MAX_BYTES_DEFINICION, type DefinicionDeOperacion } from './clasificacion.js';

// `jsonb` no admite el carácter nulo ni medios pares sueltos, y `core.mcp_operaciones.definicion` tiene tope de tamaño.
// Una definición ajena que no cabe NO se fija (queda sin poder usarse) y no tumba el listado (auditoría B7).

const MEDIO_PAR = /\p{Cs}/u;
const noAdmitido = (texto: string): boolean => texto.includes(String.fromCharCode(0)) || MEDIO_PAR.test(texto);

/** Recorre claves y textos sin recursión; de paso cuenta los espacios que `jsonb` añade tras cada `:` y `,`. */
function revisar(valor: unknown): { admitido: boolean; separadores: number } {
  const pila: unknown[] = [valor];
  let separadores = 0;
  while (pila.length > 0) {
    const v = pila.pop();
    if (typeof v === 'string' && noAdmitido(v)) return { admitido: false, separadores };
    if (v === null || typeof v !== 'object') continue;
    const claves = Object.keys(v);
    const esLista = Array.isArray(v);
    separadores += Math.max(claves.length - 1, 0) + (esLista ? 0 : claves.length);
    for (const k of claves) {
      if (!esLista && noAdmitido(k)) return { admitido: false, separadores };
      pila.push((v as Record<string, unknown>)[k]);
    }
  }
  return { admitido: true, separadores };
}

export function seGuarda(d: DefinicionDeOperacion): boolean {
  if (!definicionManejable(d)) return false;
  const r = revisar(d);
  return r.admitido && Buffer.byteLength(JSON.stringify(d)) + r.separadores <= MAX_BYTES_DEFINICION;
}
