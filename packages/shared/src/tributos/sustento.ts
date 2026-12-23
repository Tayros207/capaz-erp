import type { Regimen, TipoDeComprobante } from '../contratos/fiscal.js';

// Qué vale una compra ante SUNAT según el papel que la respalda. Regla pura: la usan las pantallas y el servidor.
// Base: art. 37 de la Ley del Impuesto a la Renta (boletas y tickets de proveedores del Nuevo RUS, con tope) y art. 4, numeral 3.2, del
// Reglamento de Comprobantes de Pago (la boleta debe llevar el RUC de quien compra). Orienta; el criterio final es del contador.

export const CLASES_DE_SUSTENTO = ['credito_y_gasto', 'gasto_con_tope', 'no_deducible'] as const;
export type ClaseDeSustento = (typeof CLASES_DE_SUSTENTO)[number];
/** Por qué: de aquí sale lo que se le dice a la persona. */
export type MotivoDeSustento = 'da_credito' | 'nuevo_rus_con_ruc' | 'sin_ruc' | 'ruc_sin_dato' | 'no_es_nuevo_rus' | 'sin_codigo';
export type Sustento = { clase: ClaseDeSustento; motivo: MotivoDeSustento };

/** Solo la factura, las notas y el recibo de servicios públicos dan crédito fiscal; la boleta y el ticket no. */
const DAN_CREDITO: ReadonlySet<TipoDeComprobante> = new Set(['01', '07', '08', '14']);
export const daCreditoFiscal = (tipo: TipoDeComprobante): boolean => DAN_CREDITO.has(tipo);
/** La boleta y el ticket: valen como gasto solo si los dio un proveedor del Nuevo RUS y llevan el RUC de la empresa. */
export const pideRucDelComprador = (tipo: TipoDeComprobante): boolean => tipo === '03' || tipo === '12';

export type DatosDeSustento = {
  tipo: TipoDeComprobante;
  /** ¿Salió con el RUC de la empresa? `null` = nadie lo anotó. */
  conRucDelComprador: boolean | null;
  proveedorEsNuevoRus: boolean;
};

export function sustentoDeCompra(c: DatosDeSustento): Sustento {
  if (daCreditoFiscal(c.tipo)) return { clase: 'credito_y_gasto', motivo: 'da_credito' };
  if (!pideRucDelComprador(c.tipo)) return { clase: 'no_deducible', motivo: 'sin_codigo' };
  // Primero lo que no tiene arreglo: si el proveedor no es del Nuevo RUS, da igual que lleve el RUC.
  if (!c.proveedorEsNuevoRus) return { clase: 'no_deducible', motivo: 'no_es_nuevo_rus' };
  if (c.conRucDelComprador === null) return { clase: 'no_deducible', motivo: 'ruc_sin_dato' };
  return c.conRucDelComprador ? { clase: 'gasto_con_tope', motivo: 'nuevo_rus_con_ruc' } : { clase: 'no_deducible', motivo: 'sin_ruc' };
}

const TEXTOS: Record<MotivoDeSustento, string> = {
  da_credito: 'Descuenta IGV y sirve como gasto.',
  nuevo_rus_con_ruc: 'No descuenta IGV. Sirve como gasto con tope.',
  sin_ruc: 'No descuenta IGV ni sirve como gasto: no lleva tu RUC. Pide que lo pongan.',
  ruc_sin_dato: 'No descuenta IGV. Di si salió con tu RUC para saber si sirve como gasto.',
  no_es_nuevo_rus: 'No descuenta IGV ni sirve como gasto: pide factura. Solo vale la de un proveedor del Nuevo RUS (se marca en su ficha).',
  sin_codigo: 'No descuenta IGV y Capaz no lo cuenta como gasto: consúltalo con tu contador.',
};

/** En el Nuevo RUS y en el RER la renta sale de las ventas: el gasto no la cambia. */
export const elGastoCambiaLaRenta = (regimen: Regimen): boolean => regimen === 'rmt' || regimen === 'general';

/** Una línea: qué vale este comprobante de compra. Sin saber el régimen no se dice nada de la renta. */
export function textoDeSustento(s: Sustento, regimen: Regimen | null): string {
  if (regimen === null) return TEXTOS[s.motivo];
  if (regimen === 'nrus') return 'En el Nuevo RUS las compras no descuentan IGV ni cambian la cuota.';
  return elGastoCambiaLaRenta(regimen) ? TEXTOS[s.motivo] : `${TEXTOS[s.motivo]} En tu régimen el gasto no cambia la renta.`;
}
