import {
  formatearSoles,
  MEDIOS_DE_PAGO_AL_PERSONAL,
  NOMBRE_DE_CLASE_DE_CONCEPTO,
  NOMBRE_DE_MEDIO_AL_PERSONAL,
  NOMBRE_DE_PERIODO_DE_PAGO,
  tipoDeClase,
  type AcuerdoDePagoDto,
  type AdelantoDto,
  type Centimos,
  type ClaseDeConcepto,
  type DescuentoPropuestoDto,
  type EntradaDe,
  type FilaDePagoDto,
  type MedioDePagoAlPersonal,
  type PagoAlPersonalDto,
  type PeriodoDePago,
} from '@capaz/shared';
import type { TonoDeInsignia } from '../../shared/ui/insignia.tsx';

// Lógica pura de las pantallas de pagos al personal: la cuenta de un pago, sus validaciones y los argumentos de las
// herramientas. Sin React ni red: se prueba en `logica-pagos.spec.ts`. En pantalla se dice «Le toca», «Descuentos» y
// «A pagar»; nunca «bruto», «neto» ni «líneas».

export type Periodo = { desde: string; hasta: string };

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'set', 'oct', 'nov', 'dic'] as const;
const partes = (dia: string): { d: number; m: string } => ({ d: Number(dia.slice(8, 10)), m: MESES[Number(dia.slice(5, 7)) - 1] ?? '' });

/** «14 al 20 dic», «28 dic al 3 ene» o «5 dic». */
export function textoDePeriodo(p: Periodo): string {
  const a = partes(p.desde);
  const b = partes(p.hasta);
  if (p.desde === p.hasta) return `${a.d} ${a.m}`;
  return a.m === b.m ? `${a.d} al ${b.d} ${b.m}` : `${a.d} ${a.m} al ${b.d} ${b.m}`;
}

const diaCorto = (dia: string): string => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'] as const;
/** «dom 20 dic». */
const diaConNombre = (dia: string): string => `${DIAS[new Date(`${dia}T00:00:00Z`).getUTCDay()]} ${textoDePeriodo({ desde: dia, hasta: dia })}`;

/**
 * Cuándo se paga (o se pagó) esa fila. Sin pagar, la fecha es el último día de su período: pasado ese día está atrasado.
 * Vacío si todavía no se sabe de qué período es.
 */
export function textoDeFechaDePago(f: Pick<FilaDePagoDto, 'situacion' | 'pago' | 'periodo'>): string {
  if (f.situacion === 'pagado') return f.pago?.pagadoEl ? `Se le pagó el ${diaConNombre(f.pago.pagadoEl)}` : '';
  if (!f.periodo) return '';
  return `${f.situacion === 'atrasado' ? 'Debió pagarse el' : 'Se le paga el'} ${diaConNombre(f.periodo.hasta)}`;
}

// --- La lista de a quién pagar ---

export type SituacionDeFila = FilaDePagoDto['situacion'];
export const ETIQUETA_DE_SITUACION: Readonly<Record<SituacionDeFila, string>> = { sin_acuerdo: 'Falta decir cuánto gana', por_pagar: 'Por pagar', atrasado: 'Atrasado', pagado: 'Pagado' };
export const TONO_DE_SITUACION: Readonly<Record<SituacionDeFila, TonoDeInsignia>> = { sin_acuerdo: 'aviso', por_pagar: 'info', atrasado: 'peligro', pagado: 'exito' };

/** «Pagado 13/12» cuando ya se pagó; si no, la situación tal cual. */
export const insigniaDeFila = (f: Pick<FilaDePagoDto, 'situacion' | 'pago'>): string =>
  f.situacion === 'pagado' && f.pago?.pagadoEl ? `Pagado ${diaCorto(f.pago.pagadoEl)}` : ETIQUETA_DE_SITUACION[f.situacion];

/** Lo que se le entrega (o entregó) a la persona de esa fila; nulo si todavía no se sabe cuánto gana. */
export const aPagarDeFila = (f: Pick<FilaDePagoDto, 'pago' | 'propuesta'>): number | null => f.pago?.aPagarCentimos ?? f.propuesta?.aPagarCentimos ?? null;

/**
 * Le toca un período incompleto (se cambió cada cuánto se le paga, o un pago cortó el período) y nadie ha escrito aún
 * cuánto le toca por esos días: el monto de su acuerdo no vale, no se prorratea y no entra en «pagar a varios».
 */
export const faltaElMonto = (f: Pick<FilaDePagoDto, 'pago' | 'periodoRecortado'>): boolean => f.periodoRecortado && f.pago === null;

/** «S/ 350.00 + extras S/ 20.00 − descuentos S/ 50.00»; vacío si no hay extras ni descuentos. */
export function cuentaCorta(f: Pick<FilaDePagoDto, 'pago' | 'propuesta'>): string {
  const base = f.pago?.baseCentimos ?? f.propuesta?.baseCentimos ?? 0;
  const extras = f.pago?.extrasCentimos ?? 0;
  const soloAdelantos = !f.pago || f.pago.conceptos.every((c) => c.tipo === 'extra' || c.clase === 'adelanto');
  const descuentos = f.pago?.descuentosCentimos ?? f.propuesta?.descuentos.reduce((s, d) => s + d.montoCentimos, 0) ?? 0;
  if (extras === 0 && descuentos === 0) return '';
  return [formatearSoles(base), extras > 0 ? `+ extras ${formatearSoles(extras)}` : '', descuentos > 0 ? `− ${soloAdelantos ? 'adelantos' : 'descuentos'} ${formatearSoles(descuentos)}` : ''].filter(Boolean).join(' ');
}

export function textoPorPagar(p: { personas: number; totalCentimos: number }): string {
  if (p.personas === 0) return 'Todos están al día';
  return `Por pagar: ${p.personas} ${p.personas === 1 ? 'persona' : 'personas'} · ${formatearSoles(p.totalCentimos)}`;
}

const contar = (n: number, uno: string, varios: string): string => (n === 0 ? '' : `${n} ${n === 1 ? uno : varios}`);

/** La asistencia del período como dato («1 falta · 2 tardanzas»); no descuenta nada por su cuenta. */
export function textoDeAsistencia(a: FilaDePagoDto['asistencia']): string {
  if (!a || a.presentes + a.tardanzas + a.faltas + a.permisos + a.descansos === 0) return 'Sin asistencia marcada en el período';
  const texto = [contar(a.faltas, 'falta', 'faltas'), contar(a.tardanzas, 'tardanza', 'tardanzas'), contar(a.permisos, 'permiso', 'permisos')].filter(Boolean).join(' · ');
  return texto || 'Sin faltas ni tardanzas';
}

// --- Cómo se le paga ---

/** Los medios como opciones de un filtro de un toque. */
export const MEDIOS: ReadonlyArray<{ valor: MedioDePagoAlPersonal; texto: string }> = MEDIOS_DE_PAGO_AL_PERSONAL.map((valor) => ({ valor, texto: NOMBRE_DE_MEDIO_AL_PERSONAL[valor] }));

export type FormularioDeAcuerdo = { monto: Centimos | null; periodo: PeriodoDePago; medio: MedioDePagoAlPersonal; /** Lo que descuenta por cada falta; vacío = el sistema no sugiere nada. */ porFalta: Centimos | null };
/** Los montos del servidor ya son céntimos enteros: solo se les pone la marca del tipo. */
const centimos = (n: number): Centimos => n as Centimos;

export const acuerdoInicial = (a?: AcuerdoDePagoDto | null): FormularioDeAcuerdo => ({
  monto: a ? centimos(a.montoCentimos) : null,
  periodo: a?.periodo ?? 'semanal',
  medio: a?.medioHabitual ?? 'efectivo',
  porFalta: a?.porFaltaCentimos ? centimos(a.porFaltaCentimos) : null,
});
export const validarAcuerdo = (f: FormularioDeAcuerdo): string | undefined => (f.monto === null || f.monto <= 0 ? 'Escribe cuánto gana, mayor que cero.' : undefined);
/** El descuento por falta no puede ser mayor que lo que gana en el período. */
export const validarPorFalta = (f: FormularioDeAcuerdo): string | undefined => (f.porFalta !== null && f.monto !== null && f.porFalta > f.monto ? 'No puede ser más de lo que gana en el período.' : undefined);
export const argumentosDeAcuerdo = (colaboradorId: string, f: FormularioDeAcuerdo): EntradaDe<'acuerdo_pago_fijar'> => ({
  colaboradorId,
  periodo: f.periodo,
  montoCentimos: f.monto as number,
  medioHabitual: f.medio,
  porFaltaCentimos: f.porFalta && f.porFalta > 0 ? f.porFalta : null,
});
/** «S/ 350.00 cada semana · Efectivo». */
export const textoDeAcuerdo = (a: Pick<AcuerdoDePagoDto, 'montoCentimos' | 'periodo' | 'medioHabitual'>): string =>
  `${formatearSoles(a.montoCentimos)} ${NOMBRE_DE_PERIODO_DE_PAGO[a.periodo]} · ${NOMBRE_DE_MEDIO_AL_PERSONAL[a.medioHabitual]}`;

// --- La cuenta de un pago ---

export type LineaLibre = { clave: number; clase: ClaseDeConcepto; monto: Centimos | null; descripcion: string };
export type AdelantoDelPago = { adelantoId: string; codigo: string; disponibleCentimos: number; monto: Centimos | null; /** En pausa: no se propone, pero se puede descontar a mano. */ pausado: boolean };
export type FormularioDePago = {
  base: Centimos | null;
  extras: LineaLibre[];
  descuentos: LineaLibre[];
  adelantos: AdelantoDelPago[];
  fecha: string;
  medio: MedioDePagoAlPersonal;
  operacion: string;
  nota: string;
};
/** Un pago que se va a hacer: de quién, de qué período y con qué cuenta de partida. */
export type PagoPorHacer = {
  colaboradorId: string;
  colaboradorNombre: string;
  periodo: Periodo;
  /** El pago ya guardado «para después», si lo hay. */
  pendienteId: string | null;
  /** El pago anulado que este corrige, si viene de «Corregir». */
  corrigeA: string | null;
  asistencia: FilaDePagoDto['asistencia'];
  /** Lo que el sistema sugiere descontar por las faltas del período; nunca viene ya aplicado. */
  faltaSugerida: FilaDePagoDto['faltaSugerida'];
  /** Un pago suelto: un solo día, con su motivo obligatorio en la nota. */
  suelto: boolean;
  /** El período no es uno entero y hay que escribir cuánto le toca: lo que dice su acuerdo, solo como referencia. */
  periodoIncompleto?: { acuerdoCentimos: number | null; cada: PeriodoDePago | null } | null;
  inicial: FormularioDePago;
};

let siguienteClave = 1;
export const lineaNueva = (clase: ClaseDeConcepto): LineaLibre => ({ clave: siguienteClave++, clase, monto: null, descripcion: '' });

const deAdelanto = (d: DescuentoPropuestoDto, monto: number): AdelantoDelPago => ({ adelantoId: d.adelantoId, codigo: d.codigo, disponibleCentimos: d.saldoCentimos, monto: monto > 0 ? centimos(monto) : null, pausado: d.pausado });

/** La cuenta de un pago ya guardado. `contado`: sus descuentos ya cuentan en el saldo del adelanto (pago por pagar). */
export function cuentaDePago(pago: PagoAlPersonalDto, otros: readonly DescuentoPropuestoDto[], contado: boolean): Pick<FormularioDePago, 'base' | 'extras' | 'descuentos' | 'adelantos' | 'nota'> {
  const libres = pago.conceptos.filter((c) => c.clase !== 'adelanto').map((c): LineaLibre => ({ ...lineaNueva(c.clase), monto: centimos(c.montoCentimos), descripcion: c.descripcion ?? '' }));
  const suyos = pago.conceptos.flatMap((c): AdelantoDelPago[] =>
    c.adelantoId ? [{ adelantoId: c.adelantoId, codigo: c.adelantoCodigo ?? 'Adelanto', disponibleCentimos: (c.adelantoSaldoCentimos ?? 0) + (contado ? c.montoCentimos : 0), monto: centimos(c.montoCentimos), pausado: false }] : [],
  );
  const usados = new Set(suyos.map((a) => a.adelantoId));
  return {
    base: centimos(pago.baseCentimos),
    extras: libres.filter((l) => tipoDeClase(l.clase) === 'extra'),
    descuentos: libres.filter((l) => tipoDeClase(l.clase) === 'descuento'),
    adelantos: [...suyos.filter((a) => a.disponibleCentimos > 0), ...otros.filter((d) => !usados.has(d.adelantoId)).map((d) => deAdelanto(d, 0))],
    nota: pago.nota ?? '',
  };
}

/** Lo que se abre al tocar a una persona: su pago guardado o lo que el sistema propone. Nulo si no hay nada que pagar. */
export function porHacerDeFila(f: FilaDePagoDto, hoy: string): PagoPorHacer | null {
  const pendiente = f.pago?.estado === 'pendiente' ? f.pago : null;
  if (!f.periodo || f.situacion === 'pagado' || (!pendiente && !f.acuerdo)) return null;
  // Con el período incompleto, «le toca» queda vacío para que alguien lo escriba; los adelantos, sin tomar nada todavía.
  const sinMonto = faltaElMonto(f);
  const cuenta = pendiente
    ? cuentaDePago(pendiente, f.adelantos, true)
    : { base: sinMonto ? null : centimos(f.propuesta?.baseCentimos ?? f.acuerdo?.montoCentimos ?? 0), extras: [], descuentos: [], adelantos: f.adelantos.map((d) => deAdelanto(d, sinMonto ? 0 : d.montoCentimos)), nota: '' };
  return {
    colaboradorId: f.colaboradorId,
    colaboradorNombre: f.colaboradorNombre,
    periodo: f.periodo,
    pendienteId: pendiente?.id ?? null,
    corrigeA: null,
    asistencia: f.asistencia,
    faltaSugerida: pendiente ? null : f.faltaSugerida,
    suelto: false,
    periodoIncompleto: sinMonto ? { acuerdoCentimos: f.acuerdo?.montoCentimos ?? null, cada: f.acuerdo?.periodo ?? null } : null,
    inicial: { ...cuenta, fecha: hoy, medio: f.acuerdo?.medioHabitual ?? 'efectivo', operacion: '' },
  };
}

/** «Corregir»: el pago recién anulado vuelve a abrirse lleno, enlazado al que corrige. */
export function porHacerDePago(anulado: PagoAlPersonalDto, hoy: string): PagoPorHacer {
  return {
    colaboradorId: anulado.colaboradorId,
    colaboradorNombre: anulado.colaboradorNombre,
    periodo: { desde: anulado.periodoDesde, hasta: anulado.periodoHasta },
    pendienteId: null,
    corrigeA: anulado.id,
    asistencia: null,
    faltaSugerida: null,
    suelto: anulado.tipo === 'suelto',
    inicial: { ...cuentaDePago(anulado, [], false), fecha: anulado.pagadoEl ?? hoy, medio: anulado.medioDePago ?? 'efectivo', operacion: anulado.numeroDeOperacion ?? '' },
  };
}

const sumar = (lineas: ReadonlyArray<{ monto: Centimos | null }>): number => lineas.reduce((s, l) => s + (l.monto ?? 0), 0);

export function totalesDelFormulario(f: FormularioDePago): { leToca: number; extras: number; descuentos: number; aPagar: number } {
  const leToca = f.base ?? 0;
  const extras = sumar(f.extras);
  const descuentos = sumar(f.descuentos) + sumar(f.adelantos);
  return { leToca, extras, descuentos, aPagar: leToca + extras - descuentos };
}

export type ErroresDePago = Partial<Record<'base' | 'lineas' | 'adelantos' | 'total' | 'fecha' | 'nota', string>>;

/** Lo mismo que valida el servidor, para avisar antes de enviar. El servidor sigue siendo quien manda. */
export function validarPago(f: FormularioDePago, hoy: string, suelto = false): ErroresDePago {
  const e: ErroresDePago = {};
  if (f.base === null || f.base < 0) e.base = 'Escribe cuánto le toca.';
  if ([...f.extras, ...f.descuentos].some((l) => l.monto === null || l.monto <= 0)) e.lineas = 'Cada extra o descuento necesita su monto; si no va, quítalo.';
  if (f.adelantos.some((a) => (a.monto ?? 0) > a.disponibleCentimos)) e.adelantos = 'No puedes descontar de un adelanto más de lo que debe.';
  if (totalesDelFormulario(f).aPagar < 0) e.total = 'Los descuentos superan lo que le toca: baja algún descuento.';
  if (!f.fecha) e.fecha = 'Indica la fecha de pago.';
  else if (f.fecha > hoy) e.fecha = 'La fecha de pago no puede ser futura.';
  if (f.nota.length > 300) e.nota = 'La nota admite hasta 300 caracteres.';
  else if (suelto && !f.nota.trim()) e.nota = 'Di por qué es este pago.';
  return e;
}

type Preparar = EntradaDe<'pago_personal_preparar'>;
const aConcepto = (l: LineaLibre): NonNullable<Preparar['conceptos']>[number] => ({ clase: l.clase, montoCentimos: l.monto as number, ...(l.descripcion.trim() && { descripcion: l.descripcion.trim() }) });

/** Solo se llama con el formulario ya validado. */
export function argumentosDePreparar(p: PagoPorHacer, f: FormularioDePago): Preparar {
  const reemplazaA = p.pendienteId ?? p.corrigeA;
  return {
    colaboradorId: p.colaboradorId,
    desde: p.periodo.desde,
    hasta: p.periodo.hasta,
    baseCentimos: f.base as number,
    conceptos: [...f.extras.map(aConcepto), ...f.descuentos.map(aConcepto), ...f.adelantos.flatMap((a) => (a.monto && a.monto > 0 ? [{ clase: 'adelanto' as const, adelantoId: a.adelantoId, montoCentimos: a.monto }] : []))],
    ...(f.nota.trim() && { nota: f.nota.trim() }),
    ...(reemplazaA && { reemplazaA }),
    ...(p.suelto && { tipo: 'suelto' as const }),
  };
}

export const argumentosDePagar = (id: string, f: Pick<FormularioDePago, 'fecha' | 'medio' | 'operacion'>): EntradaDe<'pago_personal_pagar'> => ({
  id,
  fecha: f.fecha,
  medioDePago: f.medio,
  ...(f.medio !== 'efectivo' && f.operacion.trim() && { numeroDeOperacion: f.operacion.trim() }),
});

/** Si la cuenta guardada «para después» sigue igual: entonces se paga tal cual, sin rehacerla. */
export const cuentaSinCambios = (p: PagoPorHacer, f: FormularioDePago): boolean =>
  p.pendienteId !== null && JSON.stringify(argumentosDePreparar(p, p.inicial)) === JSON.stringify(argumentosDePreparar(p, f));

// --- Un pago hecho: historial y constancia ---

export type EstadoDePago = PagoAlPersonalDto['estado'];
export const ETIQUETA_DE_PAGO: Readonly<Record<EstadoDePago, string>> = { pendiente: 'Por pagar', pagado: 'Pagado', anulado: 'Anulado' };
export const TONO_DE_PAGO: Readonly<Record<EstadoDePago, TonoDeInsignia>> = { pendiente: 'info', pagado: 'exito', anulado: 'neutro' };

export type FilaDeCuenta = { concepto: string; monto: string };
const nombreDeConcepto = (c: PagoAlPersonalDto['conceptos'][number]): string =>
  c.clase === 'adelanto' ? `Adelanto ${c.adelantoCodigo ?? ''}`.trim() : [NOMBRE_DE_CLASE_DE_CONCEPTO[c.clase], c.descripcion].filter(Boolean).join(': ');

/** La cuenta completa, renglón por renglón: lo que le toca, cada extra (+) y cada descuento (−). */
export function filasDeLaCuenta(p: Pick<PagoAlPersonalDto, 'baseCentimos' | 'conceptos'> & { tipo?: PagoAlPersonalDto['tipo'] }): FilaDeCuenta[] {
  return [
    { concepto: p.tipo === 'suelto' ? 'Monto del pago' : 'Le toca por el período', monto: formatearSoles(p.baseCentimos) },
    ...p.conceptos.map((c) => ({ concepto: nombreDeConcepto(c), monto: `${c.tipo === 'extra' ? '+' : '−'} ${formatearSoles(c.montoCentimos)}` })),
  ];
}

/** Lo que la persona sigue debiendo de los adelantos que este pago descontó (cada adelanto una vez). */
export function quedaPorDescontar(p: Pick<PagoAlPersonalDto, 'conceptos'>): number {
  const porAdelanto = new Map(p.conceptos.flatMap((c) => (c.adelantoId ? [[c.adelantoId, c.adelantoSaldoCentimos ?? 0] as const] : [])));
  return [...porAdelanto.values()].reduce((s, n) => s + n, 0);
}

/** El mes `AAAA-MM` como rango de días, para filtrar el historial. */
export function rangoDeMes(mes: string): Periodo | null {
  if (!/^\d{4}-\d{2}$/.test(mes)) return null;
  const fin = new Date(Date.UTC(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)), 0)).getUTCDate();
  return { desde: `${mes}-01`, hasta: `${mes}-${String(fin).padStart(2, '0')}` };
}

// --- Adelantos: lo que falta descontar ---

export type SituacionDeAdelanto = AdelantoDto['situacion'];
export const ETIQUETA_DE_SITUACION_DE_ADELANTO: Readonly<Record<SituacionDeAdelanto, string>> = {
  por_descontar: 'Por descontar',
  descontando: 'Descontando',
  descontado: 'Descontado',
  saldado: 'Cerrado',
  por_confirmar: 'Por confirmar',
  anulado: 'Anulado',
};
export const TONO_DE_SITUACION_DE_ADELANTO: Readonly<Record<SituacionDeAdelanto, TonoDeInsignia>> = { por_descontar: 'aviso', descontando: 'info', descontado: 'exito', saldado: 'neutro', por_confirmar: 'aviso', anulado: 'neutro' };

/** Lo que la persona debe todavía de sus adelantos. */
export const totalPorDescontar = (adelantos: ReadonlyArray<Pick<AdelantoDto, 'saldoCentimos'>>): number => adelantos.reduce((s, a) => s + a.saldoCentimos, 0);

/** «≈ 4 pagos»: en cuántos pagos se termina de descontar con esa cuota. Vacío si no se puede calcular. */
export function pagosAproximados(monto: Centimos | null, cuota: Centimos | null): string {
  if (!monto || !cuota || cuota <= 0 || cuota > monto) return '';
  const n = Math.ceil(monto / cuota);
  return `≈ ${n} ${n === 1 ? 'pago' : 'pagos'}`;
}

/** El paso «Adelantos anteriores»: cuántos se dan por descontados y cuántos quedan debiéndose. */
export function resumenDeAnteriores(items: ReadonlyArray<Pick<AdelantoDto, 'id' | 'saldoCentimos'>>, seDeben: ReadonlySet<string>) {
  const deben = items.filter((a) => seDeben.has(a.id));
  return { deben: deben.length, debenCentimos: totalPorDescontar(deben), descontados: items.length - deben.length, descontadosCentimos: totalPorDescontar(items) - totalPorDescontar(deben) };
}
