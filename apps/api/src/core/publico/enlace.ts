// Lo que comparte todo enlace que se abre sin sesión (cotización, seguimiento de un pedido): el token, su vigencia y lo que
// se puede mostrar. En la base solo se guarda el sha256 del token.
import { createHash, randomBytes } from 'node:crypto';

export const BYTES_DE_TOKEN = 32;
/** 32 bytes en base64url sin relleno miden 43 caracteres. */
const FORMA_DE_TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const VENTANA_DE_VISTA_MS = 3_600_000;
const MS_POR_DIA = 86_400_000;

export const nuevoToken = (): string => randomBytes(BYTES_DE_TOKEN).toString('base64url');
export const hashDeToken = (token: string): string => createHash('sha256').update(token).digest('hex');
export const pareceToken = (valor: string): boolean => FORMA_DE_TOKEN.test(valor);

export type EstadoDeEnlace = 'vigente' | 'vencido' | 'revocado';

export function estadoDeEnlace(e: { venceEn: Date; revocadoEn: Date | null }, ahora: Date): EstadoDeEnlace {
  if (e.revocadoEn) return 'revocado';
  return e.venceEn.getTime() <= ahora.getTime() ? 'vencido' : 'vigente';
}

export const vencimientoDe = (ahora: Date, dias: number): Date => new Date(ahora.getTime() + dias * MS_POR_DIA);

/** La vista se cuenta si nunca se contó o si pasó una hora desde la última. */
export function contarVista(ultimaVistaEn: Date | null, ahora: Date): boolean {
  return ultimaVistaEn === null || ahora.getTime() - ultimaVistaEn.getTime() >= VENTANA_DE_VISTA_MS;
}

const LOGO_PERMITIDO = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
/** Solo una imagen incrustada: nada que la página tenga que ir a buscar afuera. */
export const logoPermitido = (url: string | null | undefined): string | null => (url && LOGO_PERMITIDO.test(url) ? url : null);

/** 2500000 → «2.500»; 1500 → «1,5». */
export function cantidadLegible(milesimas: number, unidad: string): string {
  const entera = Math.trunc(milesimas / 1000);
  const dec = String(milesimas % 1000).padStart(3, '0').replace(/0+$/, '');
  const miles = String(entera).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${dec ? `${miles},${dec}` : miles} ${unidad}`;
}
