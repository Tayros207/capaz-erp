// Resultado de una regla de dinero: pasa (con lo que calculó) o se rechaza con un código del catálogo y el
// mensaje para la persona. Las reglas son puras: no tocan la base ni conocen el ejecutor.

export type CodigoDeRegla = 'conflicto' | 'argumentos_invalidos';
export type Rechazada = { ok: false; codigo: CodigoDeRegla; mensaje: string };
export type Regla<T = object> = ({ ok: true } & T) | Rechazada;

export const rechazada = (codigo: CodigoDeRegla, mensaje: string): Rechazada => ({ ok: false, codigo, mensaje });

/** Un importe en céntimos válido: entero y dentro del rango seguro. */
export function exigirCentimos(valor: number, nombre: string): void {
  if (!Number.isSafeInteger(valor)) throw new RangeError(`«${nombre}» debe ser un entero de céntimos (llegó ${valor}).`);
}

// Las reglas de los pagos a proveedores además pueden negar por falta de permiso (p. ej. quien programó un pago no lo aprueba).
export type CodigoDeReglaDePago = CodigoDeRegla | 'sin_permiso';
export type RechazadaDePago = { ok: false; codigo: CodigoDeReglaDePago; mensaje: string };
export type ReglaDePago<T = object> = ({ ok: true } & T) | RechazadaDePago;

export const rechazadaDePago = (codigo: CodigoDeReglaDePago, mensaje: string): RechazadaDePago => ({ ok: false, codigo, mensaje });
