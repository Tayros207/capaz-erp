import { ACCIONES_DE_PAGO, type AccionDePago, type EntradaDe, type EventoDePagoDto } from '@capaz/shared';

// Lógica pura del historial de los pagos (una fila por hecho, el más reciente primero): cómo se dice cada hecho y los filtros.

export const TEXTO_DE_ACCION: Readonly<Record<AccionDePago, string>> = {
  programado: 'Pago programado',
  editado: 'Pago editado',
  primera_aprobacion: 'Primera aprobación',
  aprobado: 'Pago aprobado',
  rechazado: 'Pago rechazado',
  anulado: 'Pago anulado',
  en_lote: 'Entró a un lote',
  sacado_del_lote: 'Salió del lote',
  exportado: 'Lote exportado',
  pagado: 'Pago marcado como pagado',
  fallo: 'El pago falló',
  comprobante: 'Comprobante agregado',
  lote_armado: 'Lote armado',
  lote_anulado: 'Lote anulado',
  lote_cerrado: 'Lote cerrado',
  cuenta_creada: 'Cuenta anotada',
  cuenta_verificada: 'Cuenta verificada',
  cuenta_desactivada: 'Cuenta desactivada',
  numero_visto: 'Número de cuenta visto',
  config_cambiada: 'Ajustes cambiados',
};

export const textoDeAccion = (accion: string): string => TEXTO_DE_ACCION[accion as AccionDePago] ?? accion;

/** «Pago aprobado» más el motivo, si lo hay: lo que se lee en una línea del historial. */
export function textoDeEvento(e: Pick<EventoDePagoDto, 'accion' | 'motivo'>): { titulo: string; detalle: string | null } {
  return { titulo: textoDeAccion(e.accion), detalle: e.motivo?.trim() ? e.motivo.trim() : null };
}

export type FiltrosDeHistorial = { accion: '' | AccionDePago; pagoId: string; desde: string; hasta: string };
export const HISTORIAL_SIN_FILTROS: FiltrosDeHistorial = { accion: '', pagoId: '', desde: '', hasta: '' };

export const errorDeRangoDelHistorial = (f: Pick<FiltrosDeHistorial, 'desde' | 'hasta'>): string | undefined =>
  f.desde && f.hasta && f.desde > f.hasta ? 'La fecha «desde» no puede ser posterior a «hasta».' : undefined;

export function argumentosDeHistorial(f: FiltrosDeHistorial, limite: number, cursor?: string): EntradaDe<'pagos_historial'> {
  const args: EntradaDe<'pagos_historial'> = { limite };
  if (f.accion) args.accion = f.accion;
  if (f.pagoId) args.pagoId = f.pagoId;
  if (!errorDeRangoDelHistorial(f)) {
    if (f.desde) args.desde = f.desde;
    if (f.hasta) args.hasta = f.hasta;
  }
  if (cursor) args.cursor = cursor;
  return args;
}

/** Las acciones que se ofrecen en el filtro, en el orden en que ocurren. */
export const ACCIONES_FILTRABLES: ReadonlyArray<{ valor: AccionDePago; texto: string }> = ACCIONES_DE_PAGO.map((a) => ({ valor: a, texto: TEXTO_DE_ACCION[a] }));

// ---- Quién fue ----

export type MiembroParaNombre = { personaId: string; nombre: string };

/** «Tú» para la persona de la sesión; el nombre si se pudo leer la lista de miembros; si no, «Otra persona» (nunca el identificador). */
export function nombreDePersona(id: string | null | undefined, yoId: string | null | undefined, miembros: readonly MiembroParaNombre[] | undefined): string {
  if (!id) return '—';
  if (id === yoId) return 'Tú';
  return miembros?.find((m) => m.personaId === id)?.nombre ?? 'Otra persona';
}
