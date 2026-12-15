import {
  MAXIMO_DE_ALIAS_DE_CUENTA_PAGADORA, MAXIMO_DE_PAGOS_POR_ACCION, NOMBRES_DE_BANCO, type BancoDePago, type EntradaDe, type ErrorDeRespuesta, type EstadoDeLoteDePago, type ExportacionDeLoteDto,
  type FilaDeExportacion, type LoteDePagoDto, type PagoDto,
} from '@capaz/shared';
import type { TonoDeInsignia } from '../../../shared/ui/insignia.tsx';
import type { PermisosDePagos } from './logica-pagos.ts';

// Lógica pura de los lotes: elegir pagos aprobados y su total, el formulario de armado, qué se puede hacer con cada pago de un lote,
// y la agrupación por banco de la vista imprimible. Dinero en céntimos enteros. Se prueba en `logica-lotes.spec.ts`.

export const TEXTO_DE_ESTADO_DE_LOTE: Readonly<Record<EstadoDeLoteDePago, string>> = { armado: 'Armado', exportado: 'Exportado', cerrado: 'Cerrado', anulado: 'Anulado' };
export const TONO_DE_ESTADO_DE_LOTE: Readonly<Record<EstadoDeLoteDePago, TonoDeInsignia>> = { armado: 'info', exportado: 'aviso', cerrado: 'exito', anulado: 'neutro' };

/** Un lote sigue vivo (se puede exportar, pagar o anular) mientras está armado o exportado. */
export const loteVivo = (l: Pick<LoteDePagoDto, 'estado'>): boolean => l.estado === 'armado' || l.estado === 'exportado';

// ---- Elegir los pagos del lote ----

export type ResumenDeSeleccion = { cantidad: number; totalCentimos: number; monedas: string[] };

/** Cuántos pagos hay elegidos, cuánto suman y de qué monedas (un lote lleva una sola). */
export function resumenDeSeleccion(pagos: ReadonlyArray<Pick<PagoDto, 'id' | 'montoCentimos' | 'moneda'>>, ids: ReadonlySet<string>): ResumenDeSeleccion {
  const elegidos = pagos.filter((p) => ids.has(p.id));
  return { cantidad: elegidos.length, totalCentimos: elegidos.reduce((t, p) => t + p.montoCentimos, 0), monedas: [...new Set(elegidos.map((p) => p.moneda))] };
}

/** Lo que impide armar el lote con esta selección, o nulo si se puede intentar (el servidor vuelve a comprobar todo). */
export function problemaDeSeleccionDeLote(pagos: ReadonlyArray<Pick<PagoDto, 'id' | 'montoCentimos' | 'moneda' | 'estado'>>, ids: ReadonlySet<string>): string | null {
  const r = resumenDeSeleccion(pagos, ids);
  if (r.cantidad === 0) return 'Elige al menos un pago aprobado.';
  if (r.cantidad > MAXIMO_DE_PAGOS_POR_ACCION) return `Un lote lleva hasta ${MAXIMO_DE_PAGOS_POR_ACCION} pagos.`;
  if (r.monedas.length > 1) return 'Un lote lleva pagos de una sola moneda.';
  if (pagos.some((p) => ids.has(p.id) && p.estado !== 'aprobado')) return 'Solo entran pagos aprobados.';
  return null;
}

// ---- Formulario de armado ----

export type FormularioDeLote = { cuentaId: string; alias: string; banco: '' | BancoDePago; ultimos4: string };
export type ErroresDeLote = Partial<Record<'alias' | 'ultimos4', string>>;

export const loteEnBlanco = (cuentaPrincipalId = ''): FormularioDeLote => ({ cuentaId: cuentaPrincipalId, alias: '', banco: '', ultimos4: '' });

/** Mismo criterio que el servidor: el alias no admite 8 o más cifras seguidas (para que nadie pegue un número completo). */
export const aliasLlevaNumero = (alias: string): boolean => /\d{8,}/.test(alias.replace(/[\s-]/g, ''));

export function validarLote(f: FormularioDeLote): ErroresDeLote {
  const e: ErroresDeLote = {};
  const alias = f.alias.trim();
  if (alias.length > MAXIMO_DE_ALIAS_DE_CUENTA_PAGADORA) e.alias = `El alias admite hasta ${MAXIMO_DE_ALIAS_DE_CUENTA_PAGADORA} caracteres.`;
  else if (aliasLlevaNumero(alias)) e.alias = 'El alias no lleva números de cuenta: solo un nombre corto.';
  if (f.ultimos4.trim() && !/^[0-9]{1,4}$/.test(f.ultimos4.trim())) e.ultimos4 = 'Anota solo las últimas 4 cifras de la cuenta.';
  return e;
}

export function argumentosDeArmarLote(f: FormularioDeLote, pagoIds: readonly string[]): EntradaDe<'lote_armar'> {
  const args: EntradaDe<'lote_armar'> = { pagoIds: [...pagoIds] };
  if (f.cuentaId) args.cuentaId = f.cuentaId;
  if (f.alias.trim()) args.cuentaPagadoraAlias = f.alias.trim();
  if (f.banco) args.cuentaPagadoraBanco = f.banco;
  if (f.ultimos4.trim()) args.cuentaPagadoraUltimos4 = f.ultimos4.trim();
  return args;
}

/**
 * El mensaje de un armado rechazado, línea por línea: el servidor nombra cada pago con su problema (todo o nada), a veces como
 * candidatas y a veces dentro del mensaje separado por líneas o punto y coma.
 */
export function lineasDeProblemaDeLote(error: Pick<ErrorDeRespuesta, 'mensaje' | 'candidatas'>): string[] {
  const delMensaje = error.mensaje.split(/\n|;\s+/).map((l) => l.trim()).filter(Boolean);
  const candidatas = (error.candidatas ?? []).map((c) => (c.detalle ? `${c.nombre}: ${c.detalle}` : c.nombre));
  return [...delMensaje, ...candidatas];
}

/** «BCP soles empresa · BCP ···4821». Nada si la cuenta pagadora no se anotó. */
export function textoDeCuentaPagadora(c: LoteDePagoDto['cuentaPagadora']): string | null {
  const banco = c.banco && c.banco in NOMBRES_DE_BANCO ? NOMBRES_DE_BANCO[c.banco as BancoDePago] : c.banco;
  const partes = [c.alias, [banco, c.ultimos4 ? `···${c.ultimos4}` : null].filter(Boolean).join(' ') || null].filter(Boolean);
  return partes.length > 0 ? partes.join(' · ') : null;
}

// ---- Qué se hace con cada pago del lote ----

export type AccionesDePagoDeLote = { marcarPagado: boolean; fallo: boolean; sacar: boolean };

/** Solo un pago que sigue «en lote», de un lote vivo, y para quien paga. */
export function accionesDePagoDeLote(p: Pick<PagoDto, 'estado'>, l: Pick<LoteDePagoDto, 'estado'>, permisos: PermisosDePagos): AccionesDePagoDeLote {
  const abierto = permisos.ejecutar && loteVivo(l) && p.estado === 'en_lote';
  return { marcarPagado: abierto, fallo: abierto, sacar: abierto };
}

export const sePuedeExportarElLote = (l: Pick<LoteDePagoDto, 'estado'>, permisos: PermisosDePagos): boolean => permisos.ejecutar && loteVivo(l);
export const sePuedeAnularElLote = (l: Pick<LoteDePagoDto, 'estado'>, permisos: PermisosDePagos): boolean => permisos.ejecutar && loteVivo(l);

/** Cuánto falta por pagar del lote: el total menos lo ya pagado. */
export const faltaPorPagarDelLote = (l: Pick<LoteDePagoDto, 'totalCentimos' | 'totalPagadoCentimos'>): number => Math.max(0, l.totalCentimos - l.totalPagadoCentimos);

// ---- Descarga del CSV ----

/** El nombre que sugiere el servidor, sin carpetas ni caracteres que un sistema de archivos rechace. */
export function nombreSeguroDeArchivo(nombre: string, respaldo = 'lote-de-pago.csv'): string {
  const sinControl = [...nombre].map((c) => (c.charCodeAt(0) < 32 ? '-' : c)).join('');
  const limpio = sinControl.replace(/[\\/:*?"<>|]/g, '-').replace(/^\.+/, '').trim().slice(0, 120);
  return limpio || respaldo;
}

// ---- Vista imprimible ----

export type GrupoDeBanco = { banco: BancoDePago; nombreDeBanco: string; filas: FilaDeExportacion[]; cantidad: number; totalCentimos: number };

/** Las filas por banco (en el orden en que llegaron, que ya es por banco) con la cantidad y el subtotal de cada grupo. */
export function agruparPorBanco(filas: readonly FilaDeExportacion[]): GrupoDeBanco[] {
  const grupos = new Map<BancoDePago, GrupoDeBanco>();
  for (const f of filas) {
    const g = grupos.get(f.banco) ?? { banco: f.banco, nombreDeBanco: f.nombreDeBanco, filas: [], cantidad: 0, totalCentimos: 0 };
    g.filas.push(f);
    g.cantidad += 1;
    g.totalCentimos += f.montoCentimos;
    grupos.set(f.banco, g);
  }
  return [...grupos.values()];
}

/** El total de la vista imprimible calculado de sus filas, y si coincide con el que dijo el servidor (si no, no se debe imprimir). */
export function totalDeLaVista(imprimible: Pick<ExportacionDeLoteDto['imprimible'], 'filas' | 'totalCentimos'>): { totalCentimos: number; cuadra: boolean } {
  const total = imprimible.filas.reduce((t, f) => t + f.montoCentimos, 0);
  return { totalCentimos: total, cuadra: total === imprimible.totalCentimos };
}

/** Cuántos pagos dice «N pagos» en singular o plural. */
export const textoDeCantidadDePagos = (n: number): string => `${n} ${n === 1 ? 'pago' : 'pagos'}`;
