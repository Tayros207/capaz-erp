// Lo que se va a enviar a una plataforma ajena, escrito sin esconder nada: lo invisible (controles, caracteres que cambian
// la dirección del texto, espacios raros) se ve como `\u{XXXX}`. Mismo criterio que el servidor
// (`apps/api/src/modules/mcp/domain/texto-revisable.ts`), para que lo que se revisa aquí sea lo que se confirma allá.

const ESCONDIDOS = /(?![\n ])[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Zs}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u{2800}]/gu;

const codigo = (c: string): string => `\\u{${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}}`;

export const aLaVista = (texto: string): string => texto.replace(ESCONDIDOS, codigo);

/** Los datos como JSON legible: los saltos de línea dentro de un texto quedan como `\n`. */
export const datosALaVista = (datos: unknown): string => aLaVista(JSON.stringify(datos ?? {}, null, 2));
