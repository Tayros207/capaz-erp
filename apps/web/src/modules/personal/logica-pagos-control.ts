import { formatearSoles, NOMBRE_DE_MEDIO_AL_PERSONAL, NOMBRE_DE_PERIODO_DE_PAGO, type AdelantoDto, type Centimos, type EntradaDe, type FilaDePagoDto, type MedioDePagoAlPersonal, type PagoAlPersonalDto, type ResumenDePagosAlPersonalDto } from '@capaz/shared';
import { aPagarDeFila, cuentaDePago, faltaElMonto, ETIQUETA_DE_SITUACION_DE_ADELANTO, lineaNueva, textoDePeriodo, TONO_DE_SITUACION_DE_ADELANTO, type FormularioDePago, type PagoPorHacer, type Periodo } from './logica-pagos.ts';

// Lógica pura de la segunda parte de pagos: pagar a varios, pagos sueltos, la falta sugerida, lo que se le hace a un
// adelanto después de darlo (cuota, pausa, devolución) y el resumen del mes con su hoja para el contador.
// Sin React ni red: se prueba en `logica-pagos-control.spec.ts`.

const centimos = (n: number): Centimos => n as Centimos;
const personas = (n: number): string => (n === 1 ? '1 persona' : `${n} personas`);

// --- Un pago: de período o suelto ---

/** «Del 14 al 20 dic» o «Pago suelto». */
export const textoDelPago = (p: Pick<PagoAlPersonalDto, 'tipo' | 'periodoDesde' | 'periodoHasta'>): string =>
  p.tipo === 'suelto' ? 'Pago suelto' : `Del ${textoDePeriodo({ desde: p.periodoDesde, hasta: p.periodoHasta })}`;

// --- Pagar a varios ---

/** Se puede pagar de un toque: toca pagarle y la cuenta ya está hecha (propuesta o pago guardado). */
export const sePuedeElegir = (f: FilaDePagoDto): boolean => (f.situacion === 'por_pagar' || f.situacion === 'atrasado') && (f.propuesta !== null || f.pago?.estado === 'pendiente') && !faltaElMonto(f);

/** «Período incompleto (del 16 al 31 dic): escribe cuánto le toca por esos días. Su acuerdo es S/ 1,500.00 cada mes.» */
export function avisoDePeriodoIncompleto(p: Pick<PagoPorHacer, 'periodo' | 'periodoIncompleto'>): string | null {
  if (!p.periodoIncompleto) return null;
  const { acuerdoCentimos, cada } = p.periodoIncompleto;
  const referencia = acuerdoCentimos !== null && cada ? ` Su acuerdo es ${formatearSoles(acuerdoCentimos)} ${NOMBRE_DE_PERIODO_DE_PAGO[cada]}, pero este período no está completo.` : '';
  return `Período incompleto (del ${textoDePeriodo(p.periodo)}): escribe cuánto le toca por esos días.${referencia}`;
}

export const idsElegibles = (filas: readonly FilaDePagoDto[]): string[] => filas.filter(sePuedeElegir).map((f) => f.colaboradorId);

/** Cuántos y cuánto suman los elegidos (solo cuentan los que de verdad se pueden pagar). */
export function totalDeElegidos(filas: readonly FilaDePagoDto[], elegidos: ReadonlySet<string>): { personas: number; totalCentimos: number } {
  const suyas = filas.filter((f) => elegidos.has(f.colaboradorId) && sePuedeElegir(f));
  return { personas: suyas.length, totalCentimos: suyas.reduce((s, f) => s + (aPagarDeFila(f) ?? 0), 0) };
}

export const textoDePagarAVarios = (t: { personas: number; totalCentimos: number }): string => (t.personas === 0 ? 'Elige a quién pagar' : `Pagar a ${t.personas} · ${formatearSoles(t.totalCentimos)}`);

/** Lo que se dice al terminar: a cuántos, cuánto y qué quedó en Dinero. */
export function resultadoDeVarios(r: { pagos: ReadonlyArray<Pick<PagoAlPersonalDto, 'aPagarCentimos'>>; totalCentimos: number }): { titulo: string; total: string; detalle: string } {
  const egresos = r.pagos.filter((p) => p.aPagarCentimos > 0).length;
  return {
    titulo: `Se pagó a ${personas(r.pagos.length)}`,
    total: formatearSoles(r.totalCentimos),
    detalle: egresos === 0 ? 'No salió dinero: todo se fue en adelantos.' : `En Dinero ${egresos === 1 ? 'quedó 1 egreso' : `quedaron ${egresos} egresos`} por aprobar, para que tu caja cuadre.`,
  };
}

// --- Pago suelto ---

export type FormularioDeSuelto = { colaboradorId: string; motivo: string; monto: Centimos | null; fecha: string; medio: MedioDePagoAlPersonal; operacion: string };
export type ErroresDeSuelto = Partial<Record<'colaboradorId' | 'motivo' | 'monto' | 'fecha', string>>;

export const sueltoInicial = (hoy: string): FormularioDeSuelto => ({ colaboradorId: '', motivo: '', monto: null, fecha: hoy, medio: 'efectivo', operacion: '' });

export function validarSuelto(f: FormularioDeSuelto, hoy: string): ErroresDeSuelto {
  const e: ErroresDeSuelto = {};
  if (!f.colaboradorId) e.colaboradorId = 'Elige a quién le pagas.';
  if (!f.motivo.trim()) e.motivo = 'Di por qué es este pago.';
  else if (f.motivo.trim().length > 300) e.motivo = 'El motivo admite hasta 300 caracteres.';
  if (f.monto === null || f.monto <= 0) e.monto = 'Escribe el monto, mayor que cero.';
  if (!f.fecha) e.fecha = 'Indica la fecha de pago.';
  else if (f.fecha > hoy) e.fecha = 'La fecha de pago no puede ser futura.';
  return e;
}

/** Solo con el formulario ya validado: un solo día (el de pago) y el motivo en la nota. */
export const argumentosDeSuelto = (f: FormularioDeSuelto): EntradaDe<'pago_personal_preparar'> => ({
  colaboradorId: f.colaboradorId,
  desde: f.fecha,
  hasta: f.fecha,
  baseCentimos: f.monto as number,
  conceptos: [],
  nota: f.motivo.trim(),
  tipo: 'suelto',
});

/** Un pago suelto guardado «para después», listo para abrirse en la hoja de pagar con su cuenta. */
export function porHacerDeSuelto(pago: PagoAlPersonalDto, fila: Pick<FilaDePagoDto, 'adelantos' | 'acuerdo'> | null, hoy: string): PagoPorHacer {
  return {
    colaboradorId: pago.colaboradorId,
    colaboradorNombre: pago.colaboradorNombre,
    periodo: { desde: pago.periodoDesde, hasta: pago.periodoHasta },
    pendienteId: pago.estado === 'pendiente' ? pago.id : null,
    corrigeA: null,
    asistencia: null,
    faltaSugerida: null,
    suelto: true,
    inicial: { ...cuentaDePago(pago, fila?.adelantos ?? [], true), fecha: hoy, medio: fila?.acuerdo?.medioHabitual ?? 'efectivo', operacion: '' },
  };
}

// --- Descuento sugerido por faltas ---

export const textoDeFaltaSugerida = (s: { faltas: number; montoCentimos: number }): string => `Descontar ${s.faltas} ${s.faltas === 1 ? 'falta' : 'faltas'} · ${formatearSoles(s.montoCentimos)}`;

/** Ya hay una línea de falta en la cuenta: la sugerencia no se ofrece otra vez. */
export const yaDescuentaFaltas = (f: Pick<FormularioDePago, 'descuentos'>): boolean => f.descuentos.some((l) => l.clase === 'falta');

/** Agrega la línea de falta sugerida (una sola vez). */
export function conFaltaSugerida(f: FormularioDePago, s: { faltas: number; montoCentimos: number }): FormularioDePago {
  if (yaDescuentaFaltas(f)) return f;
  return { ...f, descuentos: [...f.descuentos, { ...lineaNueva('falta'), monto: centimos(s.montoCentimos) }] };
}

// --- Adelantos: cuota, pausa y devolución ---

export const textoDeCuota = (a: Pick<AdelantoDto, 'cuotaCentimos'>): string => (a.cuotaCentimos ? `${formatearSoles(a.cuotaCentimos)} por pago` : 'Todo en el siguiente pago');

export type FormularioDeCuota = { todo: boolean; cuota: Centimos | null };
export const cuotaInicial = (a: Pick<AdelantoDto, 'cuotaCentimos'>): FormularioDeCuota => ({ todo: a.cuotaCentimos === null, cuota: a.cuotaCentimos ? centimos(a.cuotaCentimos) : null });
export function validarCuota(f: FormularioDeCuota, montoCentimos: number): string | undefined {
  if (f.todo) return undefined;
  if (f.cuota === null || f.cuota <= 0) return 'Escribe cuánto descontar por pago.';
  return f.cuota > montoCentimos ? 'La cuota no puede ser mayor que el adelanto.' : undefined;
}
export const argumentosDeCuota = (id: string, f: FormularioDeCuota): EntradaDe<'adelanto_ajustar'> => ({ id, cuotaCentimos: f.todo ? null : (f.cuota as number) });

/** En pausa de verdad: todavía debe algo, ya se confirmó y no se propone descontarlo. */
export const enPausa = (a: Pick<AdelantoDto, 'pausado' | 'saldoCentimos' | 'situacion' | 'estado'>): boolean => a.pausado && a.estado === 'registrado' && a.saldoCentimos > 0 && a.situacion !== 'por_confirmar';

/** La insignia de un adelanto en las listas: «En pausa» manda sobre su situación. */
export const insigniaDeAdelanto = (a: Pick<AdelantoDto, 'pausado' | 'saldoCentimos' | 'situacion' | 'estado'>): { tono: (typeof TONO_DE_SITUACION_DE_ADELANTO)[AdelantoDto['situacion']]; texto: string } =>
  enPausa(a) ? { tono: 'neutro', texto: 'En pausa' } : { tono: TONO_DE_SITUACION_DE_ADELANTO[a.situacion], texto: ETIQUETA_DE_SITUACION_DE_ADELANTO[a.situacion] };

/** Se le puede cambiar la cuota, pausar o anotar una devolución: vivo, confirmado y con algo por descontar. */
export const sePuedeAjustar = (a: Pick<AdelantoDto, 'estado' | 'situacion' | 'saldoCentimos'>): boolean => a.estado === 'registrado' && a.saldoCentimos > 0 && a.situacion !== 'por_confirmar' && a.situacion !== 'saldado';

export type FormularioDeDevolucion = { monto: Centimos | null; fecha: string; medio: MedioDePagoAlPersonal; nota: string };
export type ErroresDeDevolucion = Partial<Record<'monto' | 'fecha', string>>;
export const devolucionInicial = (a: Pick<AdelantoDto, 'saldoCentimos'>, hoy: string): FormularioDeDevolucion => ({ monto: centimos(a.saldoCentimos), fecha: hoy, medio: 'efectivo', nota: '' });

export function validarDevolucion(f: FormularioDeDevolucion, a: Pick<AdelantoDto, 'saldoCentimos' | 'fecha'>, hoy: string): ErroresDeDevolucion {
  const e: ErroresDeDevolucion = {};
  if (f.monto === null || f.monto <= 0) e.monto = 'Escribe cuánto devolvió.';
  else if (f.monto > a.saldoCentimos) e.monto = `Solo le falta descontar ${formatearSoles(a.saldoCentimos)}.`;
  if (!f.fecha) e.fecha = 'Indica la fecha.';
  else if (f.fecha > hoy) e.fecha = 'La fecha no puede ser futura.';
  else if (f.fecha < a.fecha) e.fecha = 'No puede ser anterior al adelanto.';
  return e;
}

export const argumentosDeDevolucion = (adelantoId: string, f: FormularioDeDevolucion): EntradaDe<'adelanto_devolucion_registrar'> => ({
  adelantoId,
  montoCentimos: f.monto as number,
  fecha: f.fecha,
  medioDePago: f.medio,
  ...(f.nota.trim() && { nota: f.nota.trim() }),
});

// --- Resumen del mes ---

const NOMBRES_DE_MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'] as const;

/** `2026-12` a partir de `2026-12-19`. */
export const mesDe = (dia: string): string => dia.slice(0, 7);

/** El mes `AAAA-MM` corrido `cuantos` meses (negativo: hacia atrás). */
export function correrMes(mes: string, cuantos: number): string {
  const total = Number(mes.slice(0, 4)) * 12 + (Number(mes.slice(5, 7)) - 1) + cuantos;
  return `${String(Math.floor(total / 12)).padStart(4, '0')}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/** «Diciembre 2026». */
export function nombreDeMes(mes: string): string {
  const nombre = NOMBRES_DE_MES[Number(mes.slice(5, 7)) - 1] ?? mes;
  return `${nombre.charAt(0).toUpperCase()}${nombre.slice(1)} ${mes.slice(0, 4)}`;
}

/** El mes como rango de días para pedir el resumen. */
export function rangoDelMes(mes: string): Periodo {
  const fin = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();
  return { desde: `${mes}-01`, hasta: `${mes}-${String(fin).padStart(2, '0')}` };
}

/** `350.00`: soles con punto decimal y sin separador de miles, como lo espera una hoja de cálculo. */
const enSoles = (c: number): string => `${c < 0 ? '-' : ''}${Math.floor(Math.abs(c) / 100)}.${String(Math.abs(c) % 100).padStart(2, '0')}`;

/** Una celda de CSV. Lo que empieza como fórmula se neutraliza con un apóstrofo (no se ejecuta al abrirlo en Excel). */
function celda(valor: string): string {
  const seguro = /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
  return /[",\n\r]/.test(seguro) ? `"${seguro.replaceAll('"', '""')}"` : seguro;
}

const TITULOS = ['Código', 'Fecha de pago', 'Persona', 'Documento', 'Tipo', 'Período', 'Le toca', 'Extras', 'Descuentos', 'Entregado', 'Medio', 'N.º de operación'] as const;

const filaDeCsv = (p: PagoAlPersonalDto): string[] => [
  p.codigo ?? '',
  p.pagadoEl ?? '',
  p.colaboradorNombre,
  p.colaboradorDocumento ?? '',
  p.tipo === 'suelto' ? 'Pago suelto' : 'Período',
  p.tipo === 'suelto' ? (p.nota ?? '') : `${p.periodoDesde} al ${p.periodoHasta}`,
  enSoles(p.baseCentimos),
  enSoles(p.extrasCentimos),
  enSoles(p.descuentosCentimos),
  enSoles(p.aPagarCentimos),
  p.medioDePago ? NOMBRE_DE_MEDIO_AL_PERSONAL[p.medioDePago] : '',
  p.numeroDeOperacion ?? '',
];

/** La hoja para el contador: una fila por pago. Lleva la marca de orden de bytes para que Excel lea bien las tildes. */
export function csvDeResumen(r: Pick<ResumenDePagosAlPersonalDto, 'filas'>): string {
  const lineas = [[...TITULOS], ...r.filas.map(filaDeCsv)].map((fila) => fila.map(celda).join(','));
  return `\uFEFF${lineas.join('\r\n')}\r\n`;
}

export const nombreDelCsvDeResumen = (mes: string): string => `pagos-al-personal-${mes}.csv`;

/** ¿Hubo algo en el mes? (pagos, adelantos o devoluciones). */
export const resumenVacio = (r: Pick<ResumenDePagosAlPersonalDto, 'pagos' | 'adelantos' | 'devoluciones'>): boolean => r.pagos.cantidad === 0 && r.adelantos.cantidad === 0 && r.devoluciones.cantidad === 0;
