// Lo que una persona ve antes de aprobar una escritura: los datos EXACTOS que se van a enviar, con todo lo que no se ve
// (caracteres de control, invisibles, los que cambian la dirección del texto, y espacios que no son el normal) escrito
// a la vista como `\u{XXXX}`. No se quita ni se recorta nada: lo mostrado y lo enviado son lo mismo.

const ESCONDIDOS = /(?![\n ])[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Zs}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u{2800}]/gu;

const codigo = (c: string): string => `\\u{${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}}`;

/**
 * JSON legible de los datos. Dentro de un texto, los saltos de línea quedan como `\n` (los pone `JSON.stringify`), así
 * que un valor no puede fingir otra estructura; los saltos que se ven son solo los del propio formato.
 */
export const datosALaVista = (datos: Record<string, unknown>): string => JSON.stringify(datos, null, 2).replace(ESCONDIDOS, codigo);

/** Un dato de una sola línea (nombre de servidor, dirección) citado dentro de un texto nuestro. */
export const lineaALaVista = (texto: string): string => texto.replace(/\n/g, '\\n').replace(ESCONDIDOS, codigo);
