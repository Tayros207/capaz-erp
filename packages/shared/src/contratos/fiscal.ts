// Catálogos y reglas tributarias puras (sin base ni pantalla). Sirven al borrador de declaración del contador.
// Solo se anotan comprobantes que se emitieron fuera de Capaz: aquí no se emite nada.

export const TIPOS_DE_COMPROBANTE = ['01', '03', '07', '08', '12', '14', '00'] as const;
export type TipoDeComprobante = (typeof TIPOS_DE_COMPROBANTE)[number];

/** Nombre corto de cada tipo según la tabla de comprobantes de SUNAT. */
export const NOMBRES_DE_COMPROBANTE: Record<TipoDeComprobante, string> = {
  '01': 'Factura',
  '03': 'Boleta de venta',
  '07': 'Nota de crédito',
  '08': 'Nota de débito',
  '12': 'Ticket de máquina registradora',
  '14': 'Recibo de servicios públicos',
  '00': 'Otro (sin código SUNAT)',
};

export const TIPOS_DE_VENTA: readonly TipoDeComprobante[] = ['01', '03', '07', '08', '12'];
export const TIPOS_DE_COMPRA: readonly TipoDeComprobante[] = ['01', '03', '07', '08', '12', '14', '00'];
/** Los tipos que restan: una nota de crédito reduce ventas o compras. */
export const esNotaDeCredito = (tipo: string): boolean => tipo === '07';

export const REGIMENES = ['nrus', 'rer', 'rmt', 'general'] as const;
export type Regimen = (typeof REGIMENES)[number];
export const NOMBRES_DE_REGIMEN: Record<Regimen, string> = {
  nrus: 'Nuevo RUS',
  rer: 'Régimen Especial (RER)',
  rmt: 'MYPE Tributario (RMT)',
  general: 'Régimen General',
};

/**
 * Pago a cuenta mensual de renta sobre los ingresos netos, en milésimas de punto porcentual (1 % = 1000).
 * RMT: 1 %; RER: 1.5 %; General: 1.5 % (o el coeficiente de la empresa, que Capaz no conoce); NRUS: cuota fija, no se calcula.
 * Valores de referencia: el contador los confirma antes de declarar.
 */
export const TASAS_DE_PAGO_A_CUENTA: Record<Regimen, number | null> = { nrus: null, rer: 1500, rmt: 1000, general: 1500 };

/** IGV de 2026: 18 % (15.5 % de IGV y 2.5 % de IPM). Se usa para avisar, no para recalcular el comprobante. */
export const TASA_IGV_EN_MILESIMAS = 180;
/** Tasa reducida de 2026 de las MYPE de restaurantes y hoteles (8 % de IGV y 2.5 % de IPM): le llega a cualquiera como compra. */
export const TASA_IGV_REDUCIDA_EN_MILESIMAS = 105;

const PESOS_RUC = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2] as const;

/** `true` si el RUC tiene 11 dígitos, un prefijo habitual (10, 15, 16, 17, 20) y dígito verificador correcto. Solo para avisar. */
export function rucEsValido(ruc: string): boolean {
  if (!/^[0-9]{11}$/.test(ruc)) return false;
  if (!['10', '15', '16', '17', '20'].includes(ruc.slice(0, 2))) return false;
  const suma = PESOS_RUC.reduce((s, peso, i) => s + peso * Number(ruc[i]), 0);
  return (11 - (suma % 11)) % 10 === Number(ruc[10]);
}

export const dniEsValido = (dni: string): boolean => /^[0-9]{8}$/.test(dni);

/** Código SUNAT del tipo de documento del tercero (RUC = 6, DNI = 1, CE = 4, pasaporte = 7, otros = 0). */
export function codigoDeDocumento(tipo: string | null | undefined): '6' | '1' | '4' | '7' | '0' | '-' {
  switch (tipo) {
    case 'ruc': return '6';
    case 'dni': return '1';
    case 'ce': return '4';
    case 'pasaporte': return '7';
    case 'otro': return '0';
    default: return '-';
  }
}

/** IGV que correspondería a una base con la tasa de 2026, redondeado al céntimo (mitad hacia arriba). */
export const igvEsperado = (baseCentimos: number, tasaEnMilesimas: number = TASA_IGV_EN_MILESIMAS): number => Math.floor((baseCentimos * tasaEnMilesimas + 500) / 1000);

/** Separa un total con IGV (por defecto al 18 %; la tasa va en milésimas del total: 18 % = 180): la base y el IGV suman el total. */
export function separarTotalConIgv(totalCentimos: number, tasaEnMilesimas: number = TASA_IGV_EN_MILESIMAS): { baseCentimos: number; igvCentimos: number } {
  const baseCentimos = Math.round((totalCentimos * 1000) / (1000 + tasaEnMilesimas));
  return { baseCentimos, igvCentimos: totalCentimos - baseCentimos };
}
