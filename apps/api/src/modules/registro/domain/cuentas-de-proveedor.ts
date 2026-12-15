import type { BancoDePago, EstadoDeCuentaDeProveedor, MonedaDePago, TipoDeNumeroDeCuenta } from '@capaz/shared';
import { NOMBRES_DE_BANCO } from '@capaz/shared';
import { rechazadaDePago, type ReglaDePago } from './regla.js';

// Cuentas de destino de los proveedores (D9, D10). Puro: el número se normaliza aquí y se cifra en la herramienta.

export type CuentaParaPagar = { id: string; proveedorId: string; moneda: MonedaDePago; estado: EstadoDeCuentaDeProveedor };

const BILLETERAS: readonly BancoDePago[] = ['yape', 'plin'];

/** `BCP ···1234`: lo único del número que se muestra en pantallas y mensajes. */
export const etiquetaDeCuenta = (banco: BancoDePago, ultimos4: string): string => `${NOMBRES_DE_BANCO[banco]} ···${ultimos4}`;

export const ultimos4DeNumero = (numero: string): string => numero.slice(-4);

/**
 * Deja el número solo con cifras (se quitan espacios y guiones) y comprueba que cuadre con el tipo y el banco:
 * cuenta de 8 a 20 cifras, CCI de 20, celular de 9 que empieza con 9; Yape y Plin solo con celular.
 */
export function normalizarNumeroDeCuenta(banco: BancoDePago, tipo: TipoDeNumeroDeCuenta, texto: string): ReglaDePago<{ numero: string; ultimos4: string }> {
  const numero = texto.replace(/[\s-]/g, '');
  if (!/^\d+$/.test(numero)) return rechazadaDePago('argumentos_invalidos', 'El número solo lleva cifras (se aceptan espacios y guiones).');
  if (BILLETERAS.includes(banco) && tipo !== 'celular') return rechazadaDePago('argumentos_invalidos', `${NOMBRES_DE_BANCO[banco]} se paga al número de celular.`);
  if (tipo === 'celular' && banco !== 'otro' && !BILLETERAS.includes(banco)) return rechazadaDePago('argumentos_invalidos', `Un número de celular es de Yape o Plin, no de ${NOMBRES_DE_BANCO[banco]}.`);
  if (tipo === 'celular' && !/^9\d{8}$/.test(numero)) return rechazadaDePago('argumentos_invalidos', 'El celular lleva 9 cifras y empieza con 9.');
  if (tipo === 'cci' && numero.length !== 20) return rechazadaDePago('argumentos_invalidos', 'El CCI lleva exactamente 20 cifras.');
  if (tipo === 'cuenta' && (numero.length < 8 || numero.length > 20)) return rechazadaDePago('argumentos_invalidos', 'El número de cuenta lleva de 8 a 20 cifras.');
  return { ok: true, numero, ultimos4: ultimos4DeNumero(numero) };
}

/** D10: una cuenta nueva no sirve hasta que otra persona la verifica (la misma, en el modo de un solo usuario). */
export function puedeVerificarse(cuenta: { estado: EstadoDeCuentaDeProveedor; creadaPor: string }, verificador: string, unSoloUsuario: boolean): ReglaDePago {
  if (cuenta.estado === 'verificada') return rechazadaDePago('conflicto', 'Esa cuenta ya está verificada.');
  if (cuenta.estado === 'inactiva') return rechazadaDePago('conflicto', 'Esa cuenta está inactiva: crea otra.');
  if (cuenta.creadaPor === verificador && !unSoloUsuario) {
    return rechazadaDePago('sin_permiso', 'La cuenta la verifica otra persona, no quien la anotó. (En el modo de un solo usuario sí puedes.)');
  }
  return { ok: true };
}

export function puedeDesactivarse(estado: EstadoDeCuentaDeProveedor): ReglaDePago {
  return estado === 'inactiva' ? rechazadaDePago('conflicto', 'Esa cuenta ya está inactiva.') : { ok: true };
}

/** ReglaDePago 3 de la §5: la cuenta es del mismo proveedor y de la misma moneda, y está verificada. */
export function cuentaSirveParaPagar(cuenta: CuentaParaPagar | null, proveedorId: string, moneda: MonedaDePago): ReglaDePago {
  if (!cuenta) return rechazadaDePago('conflicto', 'Falta la cuenta de destino del pago.');
  if (cuenta.proveedorId !== proveedorId) return rechazadaDePago('conflicto', 'Esa cuenta es de otro proveedor.');
  if (cuenta.moneda !== moneda) return rechazadaDePago('conflicto', `Esa cuenta es en ${cuenta.moneda} y el pago es en ${moneda}.`);
  if (cuenta.estado === 'pendiente') return rechazadaDePago('conflicto', 'Esa cuenta aún no está verificada: otra persona debe verificarla antes de usarla.');
  if (cuenta.estado === 'inactiva') return rechazadaDePago('conflicto', 'Esa cuenta está inactiva.');
  return { ok: true };
}

/** Al programar o editar un pago la cuenta puede estar pendiente (se verifica antes de aprobar), pero no inactiva ni de otro proveedor o moneda. */
export function cuentaPuedeAsignarse(cuenta: CuentaParaPagar | null, proveedorId: string, moneda: MonedaDePago): ReglaDePago {
  if (cuenta?.estado === 'pendiente') return cuentaSirveParaPagar({ ...cuenta, estado: 'verificada' }, proveedorId, moneda);
  return cuentaSirveParaPagar(cuenta, proveedorId, moneda);
}
