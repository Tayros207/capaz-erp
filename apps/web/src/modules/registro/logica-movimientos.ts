import { formatearSoles, type EntradaDe, type GrupoDeDeudaDto, type LineaDeMovimientoDto, type MovimientoDeListadoDto, type MovimientoDto } from '@capaz/shared';
import { formatearCantidad, milesimasATexto } from '../../shared/formato/milesimas.ts';
import { argumentosDeListado, ETIQUETA_DE_MEDIO, ETIQUETA_DE_TIPO, type FiltrosDeMovimientos } from './logica.ts';

// Lógica pura de las filas de Movimientos: qué dice cada fila (quién, de qué, por qué cuenta y con qué medio) y la vista
// «Por trabajo», que junta en una fila los pagos de una misma deuda. Sin React ni red: se prueba en `logica-movimientos.spec.ts`.

/** Las descripciones que el servidor pone solo a los abonos («Abono de CXC-…», «Adelanto de CXP-…»). */
const AUTOMATICA = /^(Abono|Adelanto) de (CXC|CXP)-/;

/** `true` si la descripción la puso el sistema al abonar (no la escribió una persona). */
export const esDescripcionAutomatica = (descripcion: string | null | undefined): boolean => AUTOMATICA.test(descripcion?.trim() ?? '');
/** `true` si la descripción automática es la de un adelanto (lo que se dejó al nacer la deuda). */
export function esAdelanto(descripcion: string | null | undefined): boolean {
  const texto = descripcion?.trim() ?? '';
  return AUTOMATICA.test(texto) && texto.startsWith('Adelanto');
}

/** Une las partes con « · », sin dejar separadores colgando por las vacías. `null` si no queda nada. */
export function conPuntos(partes: ReadonlyArray<string | null | undefined>): string | null {
  const llenas = partes.map((p) => p?.trim()).filter((p): p is string => !!p);
  return llenas.length > 0 ? llenas.join(' · ') : null;
}

export type TextosDeMovimiento = { titulo: string; detalle: string | null };
type ParaTextos = Pick<MovimientoDto, 'tipo' | 'descripcion' | 'contactoNombre' | 'deudaId'> & { deudaCodigo?: string | null; deudaConcepto?: string | null };

/** Las partes del detalle de un abono: «Abono»/«Adelanto» o lo escrito a mano, el concepto y el código de la deuda. */
function partesDeAbono(desc: string | null, m: ParaTextos): string[] {
  const codigo = m.deudaCodigo ?? null;
  const concepto = m.deudaConcepto ?? null;
  // Con la API anterior (sin código ni concepto) el detalle es la descripción tal cual.
  if (codigo === null && concepto === null) return desc ? [desc] : [];
  const cabeza = desc === null ? 'Abono' : esAdelanto(desc) ? 'Adelanto' : esDescripcionAutomatica(desc) ? 'Abono' : desc;
  return [cabeza, concepto, codigo].filter((p): p is string => !!p?.trim());
}

/**
 * Qué dice una fila: arriba quién (el contacto) o, si no hay, la descripción; abajo, de qué fue. Un abono dice
 * «Abono · {concepto} · {código}»; lo escrito a mano no se pierde. Sin nada, «Ingreso» o «Egreso».
 */
export function textosDeMovimiento(m: ParaTextos): TextosDeMovimiento {
  const desc = m.descripcion?.trim() || null;
  const contacto = m.contactoNombre?.trim() || null;
  if (m.deudaId !== null) {
    const partes = partesDeAbono(desc, m);
    if (contacto) return { titulo: contacto, detalle: conPuntos(partes) };
    // Un abono sin contacto no debería existir: el título es la primera parte del detalle.
    const [primera, ...resto] = partes;
    return { titulo: primera ?? ETIQUETA_DE_TIPO[m.tipo], detalle: conPuntos(resto) };
  }
  if (contacto) return { titulo: contacto, detalle: desc };
  if (desc) return { titulo: desc, detalle: null };
  return { titulo: ETIQUETA_DE_TIPO[m.tipo], detalle: null };
}

const RENGLONES_A_LA_VISTA = 3;

/**
 * Los productos de un movimiento, un renglón por cada uno: qué, cuánto y a qué precio (con su importe si hay varios: con
 * uno solo ya es el monto de la fila). Salen los primeros; `restantes` dice cuántos quedan para la ficha.
 */
export function renglonesDeProductos(lineas: ReadonlyArray<LineaDeMovimientoDto>): { renglones: string[]; restantes: number } {
  const renglones = lineas.slice(0, RENGLONES_A_LA_VISTA).map((l) => {
    const cuenta = `${formatearCantidad(l.cantidadMilesimas, l.unidad)} × S/ ${milesimasATexto(l.precioUnitarioMilesimas)}`;
    return conPuntos([l.descripcion, lineas.length > 1 ? `${cuenta} = ${formatearSoles(l.subtotalCentimos)}` : cuenta]) ?? cuenta;
  });
  return { renglones, restantes: lineas.length - renglones.length };
}

const mismoNombre = (a: string, b: string): boolean => a.trim().toLocaleLowerCase('es') === b.trim().toLocaleLowerCase('es');

/** Cuenta y medio de pago de una fila. Sin medio en una pata de transferencia o si se llama igual que la cuenta («Yape» / «Yape»). */
export function cuentaYMedio(m: Pick<MovimientoDto, 'cuentaNombre' | 'medioDePago' | 'transferenciaId'>): { cuenta: string; medio: string | null } {
  const medio = ETIQUETA_DE_MEDIO[m.medioDePago];
  if ((m.transferenciaId ?? null) !== null || mismoNombre(medio, m.cuentaNombre)) return { cuenta: m.cuentaNombre, medio: null };
  return { cuenta: m.cuentaNombre, medio };
}

// ---- Vista «Por trabajo» ----

/** Una fila «Por trabajo»: los pagos vigentes de una deuda, juntos. */
export type Agrupada = MovimientoDeListadoDto & { grupo: GrupoDeDeudaDto };
export const esAgrupada = (m: MovimientoDeListadoDto): m is Agrupada => m.grupo !== null;

export type Vista = 'trabajo' | 'pagos';
export const ETIQUETA_DE_VISTA: Record<Vista, string> = { trabajo: 'Por trabajo', pagos: 'Pago por pago' };
/** La vista que pide la dirección (`?ver=pagos`); cualquier otra cosa es «Por trabajo», la de siempre. */
export const vistaDe = (valor: string | null): Vista => (valor === 'pagos' ? 'pagos' : 'trabajo');

/** Argumentos de `movimientos_listar` según la vista: «Por trabajo» agrupa y solo junta lo vigente. */
export function argumentosDeVista(f: FiltrosDeMovimientos, vista: Vista, limite: number, cursor?: string): EntradaDe<'movimientos_listar'> {
  if (vista === 'pagos') return argumentosDeListado(f, limite, cursor);
  return { ...argumentosDeListado({ ...f, estado: 'activos' }, limite, cursor), agrupar: true };
}

/** «Efectivo y Yape», «Caja, BCP y Yape». */
export function enLista(partes: readonly string[]): string {
  if (partes.length <= 1) return partes[0] ?? '';
  return `${partes.slice(0, -1).join(', ')} y ${partes.at(-1)}`;
}

/** Los cobros importados del sistema anterior nombran el trabajo en su descripción («Cobro: 500 volantes»). */
const COBRO_IMPORTADO = /^Cobro:\s*/;

/**
 * De qué trabajo es una fila «Por trabajo»: lo que dice el cobro importado (el concepto de esas deudas solo es «Pedido
 * PED-…»), el concepto y el código de la deuda.
 */
export function detalleDeTrabajo(m: Pick<MovimientoDto, 'descripcion' | 'deudaConcepto' | 'deudaCodigo'>): string {
  const desc = m.descripcion?.trim() ?? '';
  const trabajo = COBRO_IMPORTADO.test(desc) ? desc.replace(COBRO_IMPORTADO, '') : null;
  return conPuntos([trabajo, m.deudaConcepto, m.deudaCodigo]) ?? '';
}

/** Una fila «Por trabajo»: antes de mandar algo a la Papelera se elige entre un pago suelto o todo junto. */
export const esFilaDeTrabajo = (m: { grupo?: Pick<GrupoDeDeudaDto, 'pagos'> | null }): boolean => !!m.grupo;

/** El título de la hoja que pide el motivo: qué se va (monto y quién), para no equivocarse de fila. */
export function tituloDeQuitar(m: ParaTextos & Pick<MovimientoDto, 'montoCentimos' | 'transferenciaId'>): string {
  if ((m.transferenciaId ?? null) !== null) return `A la papelera: transferencia de ${formatearSoles(m.montoCentimos)} (sus dos partes)`;
  return `A la papelera: ${ETIQUETA_DE_TIPO[m.tipo].toLowerCase()} de ${formatearSoles(m.montoCentimos)} · ${textosDeMovimiento(m).titulo}`;
}

/** Cuentas y medios de una fila «Por trabajo»; el medio no se repite si se llama igual que la única cuenta. */
export function cuentasYMedios(g: Pick<GrupoDeDeudaDto, 'cuentas' | 'medios'>): { cuentas: string; medios: string | null } {
  const cuentas = enLista(g.cuentas);
  const medios = enLista(g.medios.map((m) => ETIQUETA_DE_MEDIO[m]));
  return { cuentas, medios: medios && !mismoNombre(medios, cuentas) ? medios : null };
}

/** «3 pagos» o, si la deuda tiene pagos fuera de los filtros, «2 pagos · 5 en total». */
export function textoDePagos(g: Pick<GrupoDeDeudaDto, 'pagos' | 'pagosEnTotal'>): string {
  const pagos = g.pagos === 1 ? '1 pago' : `${g.pagos} pagos`;
  return g.pagosEnTotal > g.pagos ? `${pagos} · ${g.pagosEnTotal} en total` : pagos;
}

export type AvanceDeDeuda = { pagado: string; total: string; falta: string | null; porcentaje: number };

/** «Pagado S/ X de S/ Y» y «Falta S/ Z» (o nada si ya está pagada). `null` si la persona no puede ver la deuda. */
export function avanceDeDeuda(g: Pick<GrupoDeDeudaDto, 'totalCentimos' | 'saldoCentimos'>): AvanceDeDeuda | null {
  if (g.totalCentimos === null || g.saldoCentimos === null || g.totalCentimos <= 0) return null;
  const falta = Math.min(Math.max(0, g.saldoCentimos), g.totalCentimos);
  const pagado = g.totalCentimos - falta;
  // Sin redondear hacia arriba: con algo pendiente la barra nunca se ve llena.
  const porcentaje = falta === 0 ? 100 : Math.floor((pagado * 100) / g.totalCentimos);
  return { pagado: formatearSoles(pagado), total: formatearSoles(g.totalCentimos), falta: falta === 0 ? null : formatearSoles(falta), porcentaje };
}

/** «Cobrar» (por cobrar) o «Pagar» (por pagar) en la fila: si la persona puede abonar y la deuda que ve tiene saldo. */
export function accionDeAbono(g: Pick<GrupoDeDeudaDto, 'tipo' | 'saldoCentimos'>, puedeAbonar: boolean): 'Cobrar' | 'Pagar' | null {
  if (!puedeAbonar || g.saldoCentimos === null || g.saldoCentimos <= 0) return null;
  return g.tipo === 'por_cobrar' ? 'Cobrar' : 'Pagar';
}

/** La ficha de la deuda con la hoja de abono abierta (la marca se quita de la dirección al abrirla). */
export const rutaParaAbonar = (deudaId: string): string => `/m/registro/deudas/${deudaId}?nuevo=abono`;

/**
 * A dónde lleva tocar una fila: una fila «Por trabajo» abre la ficha de su deuda (con la historia), aunque tenga un solo
 * pago, si la persona puede verla; las demás, la ficha del movimiento.
 */
export function rutaDeFila(m: Pick<MovimientoDto, 'id' | 'deudaId'> & { grupo?: Pick<GrupoDeDeudaDto, 'totalCentimos'> | null }): string {
  if (m.grupo && m.deudaId && m.grupo.totalCentimos !== null) return `/m/registro/deudas/${m.deudaId}`;
  return `/m/registro/movimientos/${m.id}`;
}

type CuentaConSaldo = { saldoCentimos: number; venceEn: string | null };

/** Lo que un contacto todavía debe: el total y sus cuentas, la que vence antes primero (las que no tienen fecha, al final). */
export function loQueDebe<D extends CuentaConSaldo>(deudas: readonly D[]): { totalCentimos: number; cuentas: D[] } {
  const cuentas = [...deudas].sort((a, b) => (a.venceEn ?? '9999').localeCompare(b.venceEn ?? '9999'));
  return { totalCentimos: cuentas.reduce((total, d) => total + d.saldoCentimos, 0), cuentas };
}
