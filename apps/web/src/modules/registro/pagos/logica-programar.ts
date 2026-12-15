import { DIAS_DE_TOLERANCIA_DE_DUPLICADO, MAXIMO_DE_CONCEPTO_DE_PAGO, type Candidata, type Centimos, type CuentaDeProveedorDto, type EntradaDe, type ErrorDeRespuesta, type PagoDto } from '@capaz/shared';
import { ESTADOS_VIVOS_DE_PAGO } from '@capaz/shared';
import { etiquetaDeCuenta } from './logica-cuentas.ts';

// Lógica pura del formulario «Programar pago» y de «Editar pago». Todo pago es en soles hoy (las deudas no llevan moneda).

export type FormularioDePago = {
  /** Solo se pide sin deuda: con deuda, el proveedor es el de la deuda. */
  proveedor: { id: string; nombre: string } | null;
  concepto: string;
  monto: Centimos | null;
  /** El monto que se propuso al abrir; si no se toca, no viaja y el servidor calcula «todo lo disponible». */
  montoPropuesto: Centimos | null;
  venceEn: string;
  cuentaDestinoId: string;
};
export type ErroresDePago = Partial<Record<'proveedor' | 'concepto' | 'monto' | 'venceEn', string>>;

/** Lo que una deuda por pagar aporta al formulario (sirve igual para `DeudaDto` y `DeudaConAbonosDto`). */
export const aDeudaParaPagar = (d: { id: string; codigo: string; contactoId: string; contactoNombre: string; concepto: string; saldoCentimos: number; venceEn: string | null }): DeudaParaPagar => ({
  id: d.id, codigo: d.codigo, contactoId: d.contactoId, contactoNombre: d.contactoNombre, concepto: d.concepto, saldoCentimos: d.saldoCentimos, venceEn: d.venceEn,
});

export type DeudaParaPagar = { id: string; codigo: string; contactoId: string; contactoNombre: string; concepto: string; saldoCentimos: number; venceEn: string | null };

/** Lo que ya está programado y todavía puede pagarse de esa deuda: sus pagos vivos (pendiente, aprobado o en lote). */
export function montoComprometido(pagos: ReadonlyArray<Pick<PagoDto, 'deudaId' | 'estado' | 'montoCentimos'>>, deudaId: string): number {
  return pagos.filter((p) => p.deudaId === deudaId && (ESTADOS_VIVOS_DE_PAGO as readonly string[]).includes(p.estado)).reduce((t, p) => t + p.montoCentimos, 0);
}

/** Lo que falta por pagar de la deuda menos lo ya comprometido; nunca negativo. */
export const montoPorDefecto = (saldoCentimos: number, comprometidoCentimos: number): Centimos => Math.max(0, saldoCentimos - comprometidoCentimos) as Centimos;

export function pagoEnBlanco(): FormularioDePago {
  return { proveedor: null, concepto: '', monto: null, montoPropuesto: null, venceEn: '', cuentaDestinoId: '' };
}

/** El formulario de una deuda por pagar: el concepto y el vencimiento de la deuda y, de monto, lo que queda disponible. */
export function pagoDeUnaDeuda(d: DeudaParaPagar, comprometidoCentimos: number): FormularioDePago {
  const monto = montoPorDefecto(d.saldoCentimos, comprometidoCentimos);
  return { proveedor: { id: d.contactoId, nombre: d.contactoNombre }, concepto: d.concepto, monto: monto > 0 ? monto : null, montoPropuesto: monto > 0 ? monto : null, venceEn: d.venceEn ?? '', cuentaDestinoId: '' };
}

export function validarPago(f: FormularioDePago, hoy: string, conDeuda: boolean, disponible?: number): ErroresDePago {
  const e: ErroresDePago = {};
  if (!conDeuda && !f.proveedor) e.proveedor = 'Elige el proveedor.';
  const concepto = f.concepto.trim();
  if (!concepto) e.concepto = 'Indica el concepto.';
  else if (concepto.length > MAXIMO_DE_CONCEPTO_DE_PAGO) e.concepto = `El concepto admite hasta ${MAXIMO_DE_CONCEPTO_DE_PAGO} caracteres.`;
  if (f.monto === null) e.monto = 'Escribe el monto.';
  else if (!Number.isSafeInteger(f.monto) || f.monto <= 0) e.monto = 'El monto debe ser mayor que cero.';
  else if (disponible !== undefined && f.monto > disponible) e.monto = 'El monto supera lo que queda por pagar de la deuda (descontando otros pagos ya programados).';
  if (f.venceEn && !/^\d{4}-\d{2}-\d{2}$/.test(f.venceEn)) e.venceEn = 'Elige una fecha válida.';
  else if (!conDeuda && !f.venceEn) e.venceEn = 'Indica cuándo vence el pago.';
  else if (!conDeuda && f.venceEn < hoy) e.venceEn = 'El vencimiento no puede ser anterior a hoy.';
  return e;
}

/**
 * Argumentos de `pago_programar`. Con deuda: si el monto sigue siendo el propuesto no viaja (el servidor calcula todo lo disponible,
 * sin depender de que esta pantalla haya visto todos los pagos). Sin deuda se crea la deuda con proveedor, concepto y monto.
 */
export function argumentosDeProgramar(f: FormularioDePago, deudaId: string | null, confirmarDuplicado: boolean): EntradaDe<'pago_programar'> {
  if (f.monto === null && !deudaId) throw new Error('No se programa un pago sin monto.');
  const args: EntradaDe<'pago_programar'> = { concepto: f.concepto.trim() };
  if (deudaId) args.deudaId = deudaId;
  else if (f.proveedor) args.proveedorId = f.proveedor.id;
  if (f.monto !== null && !(deudaId && f.monto === f.montoPropuesto)) args.montoCentimos = f.monto;
  if (f.venceEn) args.venceEn = f.venceEn;
  if (f.cuentaDestinoId) args.cuentaDestinoId = f.cuentaDestinoId;
  if (confirmarDuplicado) args.confirmarDuplicado = true;
  return args;
}

// ---- Aviso de posible duplicado ----

/** El servidor responde «conflicto» con los pagos parecidos como candidatas y pide `confirmarDuplicado`. */
export const esAvisoDeDuplicado = (e: Pick<ErrorDeRespuesta, 'codigo' | 'mensaje' | 'candidatas'>): boolean =>
  e.codigo === 'conflicto' && (e.candidatas?.length ?? 0) > 0 && e.mensaje.includes('confirmarDuplicado');

export const textoDelAvisoDeDuplicado = (): string =>
  `Ya hay un pago a este proveedor por el mismo monto y con vencimiento a ${DIAS_DE_TOLERANCIA_DE_DUPLICADO} días o menos. Revisa antes de seguir; si es otro pago, confírmalo.`;

export const lineaDeCandidata = (c: Pick<Candidata, 'nombre' | 'detalle'>): string => (c.detalle ? `${c.nombre} · ${c.detalle}` : c.nombre);

// ---- Cuenta de destino ----

/** Solo se pueden elegir las cuentas verificadas, en soles; las pendientes se cuentan para avisar que falta verificarlas. */
export function cuentasParaElegir(cuentas: readonly CuentaDeProveedorDto[]): { elegibles: CuentaDeProveedorDto[]; porVerificar: number } {
  return { elegibles: cuentas.filter((c) => c.estado === 'verificada' && c.moneda === 'PEN'), porVerificar: cuentas.filter((c) => c.estado === 'pendiente').length };
}

export const textoDeOpcionDeCuenta = (c: Pick<CuentaDeProveedorDto, 'banco' | 'ultimos4' | 'titular'>): string => `${etiquetaDeCuenta(c.banco, c.ultimos4)} · ${c.titular}`;

export const avisoDeCuentasPorVerificar = (n: number): string | null =>
  n === 0 ? null : `${n === 1 ? 'Hay una cuenta' : `Hay ${n} cuentas`} por verificar: no se puede${n === 1 ? '' : 'n'} elegir hasta que otra persona la${n === 1 ? '' : 's'} verifique.`;

// ---- Editar ----

export type FormularioDeEdicion = { monto: Centimos | null; concepto: string; venceEn: string; cuentaDestinoId: string };

export const edicionDe = (p: Pick<PagoDto, 'montoCentimos' | 'concepto' | 'venceEn' | 'cuentaDestino'>): FormularioDeEdicion => ({
  monto: p.montoCentimos as Centimos, concepto: p.concepto, venceEn: p.venceEn, cuentaDestinoId: p.cuentaDestino?.id ?? '',
});

export function validarEdicion(f: FormularioDeEdicion): ErroresDePago {
  const e: ErroresDePago = {};
  const concepto = f.concepto.trim();
  if (!concepto) e.concepto = 'Indica el concepto.';
  else if (concepto.length > MAXIMO_DE_CONCEPTO_DE_PAGO) e.concepto = `El concepto admite hasta ${MAXIMO_DE_CONCEPTO_DE_PAGO} caracteres.`;
  if (f.monto === null || !Number.isSafeInteger(f.monto) || f.monto <= 0) e.monto = 'El monto debe ser mayor que cero.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.venceEn)) e.venceEn = 'Elige una fecha válida.';
  return e;
}

/** Solo viajan los datos que cambiaron; sin cambios, nulo. Quitar la cuenta de destino viaja como `null`. */
export function argumentosDeEdicion(id: string, f: FormularioDeEdicion, original: Pick<PagoDto, 'montoCentimos' | 'concepto' | 'venceEn' | 'cuentaDestino'>): EntradaDe<'pago_editar'> | null {
  const args: EntradaDe<'pago_editar'> = { id };
  let cambio = false;
  if (f.monto !== null && f.monto !== original.montoCentimos) { args.montoCentimos = f.monto; cambio = true; }
  if (f.concepto.trim() !== original.concepto) { args.concepto = f.concepto.trim(); cambio = true; }
  if (f.venceEn !== original.venceEn) { args.venceEn = f.venceEn; cambio = true; }
  const cuentaOriginal = original.cuentaDestino?.id ?? '';
  if (f.cuentaDestinoId !== cuentaOriginal) { args.cuentaDestinoId = f.cuentaDestinoId || null; cambio = true; }
  return cambio ? args : null;
}
