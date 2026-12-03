import { formatearSoles, type AjusteDeDeudaDto, type DeudaConAbonosDto, type MovimientoDto } from '@capaz/shared';
import { diaEnZona } from './logica.ts';
import { conPuntos, cuentaYMedio, esAdelanto, esDescripcionAutomatica } from './logica-movimientos.ts';

// Historia de una deuda: lo que pasó con ella, del más antiguo al más reciente, y cuánto quedaba después de cada paso.
// También el aviso de un posible pago repetido en la hoja de abono. Lógica pura: se prueba en `logica-historia.spec.ts`.

export type PasoDeHistoria = {
  clave: string;
  clase: 'inicio' | 'abono' | 'abono_anulado' | 'ajuste';
  /** `AAAA-MM-DD`. */
  dia: string;
  titulo: string;
  detalle: string | null;
  /** Positivo; en un ajuste lleva el signo del cambio. */
  montoCentimos: number;
  /** Lo que faltaba después de este paso. */
  quedaCentimos: number;
  /** En los abonos: para «Ver movimiento». */
  movimientoId: string | null;
  /** Abono vigente de una deuda por cobrar: tiene recibo. */
  conRecibo: boolean;
};

/** Palabras propias de Registro para los motivos de un cambio de total (no se importan de otros módulos). */
export const ETIQUETA_DE_MOTIVO_DE_AJUSTE: Record<AjusteDeDeudaDto['motivoCodigo'], string> = {
  igv: 'IGV',
  precio_acordado: 'Precio acordado',
  cantidad: 'Cantidad',
  lineas: 'Cambio de productos',
  error_digitacion: 'Error al escribir',
  otro: 'Otro',
};

type Abono = Pick<MovimientoDto, 'id' | 'codigo' | 'fecha' | 'montoCentimos' | 'estado' | 'medioDePago' | 'cuentaNombre' | 'descripcion' | 'motivoAnulacion' | 'creadoEn'>;
type Deuda = Pick<DeudaConAbonosDto, 'tipo' | 'fecha' | 'concepto' | 'totalOriginalCentimos'> & { abonos: readonly Abono[]; ajustes: readonly AjusteDeDeudaDto[] };
type Suceso = { dia: string; instante: string } & ({ abono: Abono } | { ajuste: AjusteDeDeudaDto });

function tituloDeAbono(tipo: Deuda['tipo'], descripcion: string | null): string {
  const adelanto = esAdelanto(descripcion);
  if (tipo === 'por_cobrar') return adelanto ? 'Dejó de adelanto' : 'Pagó';
  return adelanto ? 'Diste de adelanto' : 'Pagaste';
}

function pasoDeAbono(d: Deuda, a: Abono, quedaCentimos: number): PasoDeHistoria {
  const base = { clave: `abono-${a.id}`, dia: a.fecha, montoCentimos: a.montoCentimos, quedaCentimos, movimientoId: a.id };
  if (a.estado === 'anulado') {
    return { ...base, clase: 'abono_anulado', titulo: 'Pago anulado (no cuenta)', detalle: conPuntos([a.codigo, a.motivoAnulacion ?? 'Sin motivo']), conRecibo: false };
  }
  const escrita = a.descripcion?.trim() && !esDescripcionAutomatica(a.descripcion) ? a.descripcion : null;
  return {
    ...base,
    clase: 'abono',
    titulo: tituloDeAbono(d.tipo, a.descripcion),
    // El medio no se repite si se llama igual que la cuenta («Yape · Yape»).
    detalle: conPuntos([cuentaYMedio({ ...a, transferenciaId: null }).medio, a.cuentaNombre, a.codigo, escrita]),
    conRecibo: d.tipo === 'por_cobrar',
  };
}

function pasoDeAjuste(a: AjusteDeDeudaDto, dia: string, quedaCentimos: number): PasoDeHistoria {
  const motivo = conPuntos([ETIQUETA_DE_MOTIVO_DE_AJUSTE[a.motivoCodigo], a.motivoTexto]);
  const aFavor = a.aFavorCentimos > 0 ? `Quedó a favor ${formatearSoles(a.aFavorCentimos)}` : null;
  return {
    clave: `ajuste-${a.id}`,
    clase: 'ajuste',
    dia,
    titulo: a.montoCentimos > 0 ? 'El total subió' : 'El total bajó',
    detalle: conPuntos([`De ${formatearSoles(a.totalAnteriorCentimos)} a ${formatearSoles(a.totalNuevoCentimos)}`, motivo, aFavor]),
    montoCentimos: a.montoCentimos,
    quedaCentimos,
    movimientoId: null,
    conRecibo: false,
  };
}

/** Abonos y cambios de total mezclados por día y, dentro del día, por el momento en que se anotaron. */
function sucesosEnOrden(d: Deuda): Suceso[] {
  const sucesos: Suceso[] = [
    ...d.abonos.map((abono) => ({ dia: abono.fecha, instante: abono.creadoEn, abono })),
    // Los ajustes de monto cero no cambian nada que contar.
    ...d.ajustes.filter((a) => a.montoCentimos !== 0).map((ajuste) => ({ dia: diaEnZona(new Date(ajuste.creadoEn)), instante: ajuste.creadoEn, ajuste })),
  ];
  return sucesos.sort((x, y) => x.dia.localeCompare(y.dia) || Date.parse(x.instante) - Date.parse(y.instante));
}

/**
 * La historia de una deuda: primero «Se anotó la deuda» (con el total con que nació) y después cada abono y cada
 * cambio de total. «Queda» es el total vigente en ese momento menos los abonos vigentes hasta ahí (nunca negativo).
 */
export function historiaDeLaDeuda(d: Deuda): PasoDeHistoria[] {
  let total = d.totalOriginalCentimos;
  let abonado = 0;
  const queda = () => Math.max(0, total - abonado);
  const pasos: PasoDeHistoria[] = [
    { clave: 'inicio', clase: 'inicio', dia: d.fecha, titulo: 'Se anotó la deuda', detalle: d.concepto, montoCentimos: total, quedaCentimos: total, movimientoId: null, conRecibo: false },
  ];
  for (const s of sucesosEnOrden(d)) {
    if ('ajuste' in s) {
      total = s.ajuste.totalNuevoCentimos;
      pasos.push(pasoDeAjuste(s.ajuste, s.dia, queda()));
    } else {
      if (s.abono.estado === 'activo') abonado += s.abono.montoCentimos;
      pasos.push(pasoDeAbono(d, s.abono, queda()));
    }
  }
  return pasos;
}

/** `true` si la deuda tiene algún pago que cuenta (los anulados no). */
export const tienePagosVigentes = (d: { abonos: ReadonlyArray<Pick<MovimientoDto, 'estado'>> }): boolean => d.abonos.some((a) => a.estado === 'activo');

// ---- Posible pago repetido (hoja de abono) ----

type AbonoAnotado = Pick<MovimientoDto, 'codigo' | 'fecha' | 'montoCentimos' | 'estado'>;

/** El abono vigente de esta deuda con el mismo monto y la misma fecha que el que se está por anotar, si lo hay. */
export function pagoRepetido(abonos: readonly AbonoAnotado[], montoCentimos: number | null, fecha: string): AbonoAnotado | null {
  if (montoCentimos === null || montoCentimos <= 0) return null;
  return abonos.find((a) => a.estado === 'activo' && a.montoCentimos === montoCentimos && a.fecha === fecha) ?? null;
}

/** Aviso que no bloquea: puede ser un segundo pago igual del mismo día. */
export const avisoDePagoRepetido = (a: Pick<AbonoAnotado, 'codigo' | 'montoCentimos'>): string =>
  `Ya anotaste ${formatearSoles(a.montoCentimos)} ese día en esta deuda (${a.codigo}). Si es otro pago, puedes guardar.`;
