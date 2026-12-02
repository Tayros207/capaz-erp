import type { JsonSchemaType, JsonSchemaValidator, jsonSchemaValidator } from '@modelcontextprotocol/client';
import { AjvJsonSchemaValidator } from '@modelcontextprotocol/client/validators/ajv';
import { sanearEsquema } from '../domain/esquemas.js';
import { MAX_BYTES_ARGUMENTOS } from '../domain/limites.js';
import { limpiarTextoExterno, marcarExterno } from '../domain/contenido-externo.js';

// Validación de argumentos contra el esquema que publica el servidor, con el validador JSON Schema que trae el
// propio SDK (AJV, sin dependencias nuevas). El esquema es ajeno: se SANEA antes de compilarlo (`domain/esquemas.ts`).
// Una instancia por conexión: los esquemas de un servidor nunca comparten motor con los de otro.

const rechazo = <T>(mensaje: string): ReturnType<JsonSchemaValidator<T>> => ({ valid: false, data: undefined, errorMessage: mensaje });

export class ValidadorAcotado implements jsonSchemaValidator {
  private readonly motor = new AjvJsonSchemaValidator();

  getValidator<T>(schema: JsonSchemaType): JsonSchemaValidator<T> {
    const saneado = sanearEsquema(schema);
    if (!saneado.ok) return () => rechazo<T>(`El esquema de la operación no se acepta (${saneado.motivo}).`);
    let validar: JsonSchemaValidator<T>;
    try {
      validar = this.motor.getValidator<T>(saneado.esquema as JsonSchemaType);
    } catch {
      return () => rechazo<T>('El esquema de la operación no se pudo compilar.');
    }
    return (entrada) => {
      const r = validar(entrada);
      return r.valid ? r : rechazo<T>(limpiarTextoExterno(r.errorMessage, 300).texto);
    };
  }
}

export type ArgumentosValidados = { ok: true } | { ok: false; error: string };

/** Comprueba tamaño y esquema de los argumentos ANTES de mandar nada al servidor. */
export function validarArgumentos(v: jsonSchemaValidator, esquema: Record<string, unknown>, argumentos: Record<string, unknown>): ArgumentosValidados {
  let texto: string;
  try {
    texto = JSON.stringify(argumentos);
  } catch {
    return { ok: false, error: 'Los datos no se pueden convertir a JSON.' };
  }
  if (Buffer.byteLength(texto) > MAX_BYTES_ARGUMENTOS) return { ok: false, error: 'Los datos son demasiado grandes para la operación.' };
  const r = v.getValidator(esquema as JsonSchemaType)(argumentos);
  // El detalle sale de un esquema AJENO (y de los propios datos): va marcado como externo.
  return r.valid ? { ok: true } : { ok: false, error: `Los datos no cumplen lo que pide la operación. ${marcarExterno('Detalle del validador sobre el esquema del servidor', r.errorMessage)}` };
}
