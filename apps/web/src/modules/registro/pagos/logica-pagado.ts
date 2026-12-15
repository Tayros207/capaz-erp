import type { ArchivoDeComprobante, EntradaDe } from '@capaz/shared';
import { MAXIMO_DE_NUMERO_DE_OPERACION } from '@capaz/shared';
import type { MedioDePago } from '../logica.ts';

// Formulario de «Marcar pagado»: fecha no futura, medio de pago, cuenta de caja opcional y número de operación, archivo o ambos.

export type FormularioDePagado = { fecha: string; medioDePago: MedioDePago; cuentaId: string; numeroDeOperacion: string; archivo: ArchivoDeComprobante | null };
export type ErroresDePagado = Partial<Record<'fecha' | 'numeroDeOperacion' | 'prueba', string>>;

export const pagadoEnBlanco = (hoy: string): FormularioDePagado => ({ fecha: hoy, medioDePago: 'transferencia', cuentaId: '', numeroDeOperacion: '', archivo: null });

export function validarPagado(f: FormularioDePagado, hoy: string): ErroresDePagado {
  const e: ErroresDePagado = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha)) e.fecha = 'Elige la fecha.';
  else if (f.fecha > hoy) e.fecha = 'La fecha no puede ser futura.';
  const numero = f.numeroDeOperacion.trim();
  if (numero.length > MAXIMO_DE_NUMERO_DE_OPERACION) e.numeroDeOperacion = `El número admite hasta ${MAXIMO_DE_NUMERO_DE_OPERACION} caracteres.`;
  if (!numero && !f.archivo) e.prueba = 'Indica el número de operación, adjunta el comprobante o ambos.';
  return e;
}

export function argumentosDePagado(id: string, f: FormularioDePagado): EntradaDe<'pago_marcar_pagado'> {
  const args: EntradaDe<'pago_marcar_pagado'> = { id, fecha: f.fecha, medioDePago: f.medioDePago };
  if (f.cuentaId) args.cuentaId = f.cuentaId;
  if (f.numeroDeOperacion.trim()) args.numeroDeOperacion = f.numeroDeOperacion.trim();
  if (f.archivo) args.archivo = f.archivo;
  return args;
}
