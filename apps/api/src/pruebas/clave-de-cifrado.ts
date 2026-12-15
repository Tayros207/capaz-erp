import { randomBytes } from 'node:crypto';

/** Sin `.env` (por ejemplo en CI) no hay clave de cifrado: las pruebas ponen una propia ANTES de levantar la aplicación. */
export function asegurarClaveDeCifrado(): void {
  process.env.CONEXIONES_CLAVE ??= randomBytes(32).toString('base64');
}
