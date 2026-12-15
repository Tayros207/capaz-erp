import { MAXIMO_DE_HORARIOS, MAXIMO_DE_LIMITE_DE_PAGO_CENTIMOS, MAXIMO_DE_MOTIVO_DE_PAGO, type CambiarConfigDePagosArgs, type Centimos, type ConfigDePagosDto, type LimitesDeMonedaDto } from '@capaz/shared';

// Lógica pura de «Ajustes de pagos»: los límites en soles (céntimos enteros por dentro; el dinero nunca es decimal), los horarios
// y el modo de un solo usuario. El servidor vuelve a comprobar todo y registra cada cambio con su motivo. `logica-ajustes.spec.ts`.

export const AVISO_DE_UN_SOLO_USUARIO = 'Modo de un solo usuario activado: una misma persona programa, aprueba y paga. Los límites siguen valiendo.';
export const FRASE_DE_CONFIRMACION_DEL_MODO = 'Entiendo que se podrá programar, aprobar y pagar con la misma persona';
/** Los límites que se ofrecen: todo pago es en soles hoy (las deudas de Dinero no llevan moneda). */
export const MONEDA_DE_LOS_LIMITES = 'PEN' as const;

export type FormularioDeAjustes = {
  maxPorPago: Centimos | null;
  maxPorDia: Centimos | null;
  segundaDesde: Centimos | null;
  horarios: string;
  unSoloUsuario: boolean;
  /** La casilla «Entiendo que…»: solo hace falta al activar el modo. */
  entiendeElModo: boolean;
  motivo: string;
};
export type ErroresDeAjustes = Partial<Record<'maxPorPago' | 'maxPorDia' | 'segundaDesde' | 'horarios' | 'entiendeElModo' | 'motivo' | 'general', string>>;

export const limitesDeSoles = (c: Pick<ConfigDePagosDto, 'monedas'>): LimitesDeMonedaDto | undefined => c.monedas.find((m) => m.moneda === MONEDA_DE_LOS_LIMITES);

export function ajustesIniciales(c: ConfigDePagosDto): FormularioDeAjustes {
  const l = limitesDeSoles(c);
  return {
    maxPorPago: (l?.maxPorPagoCentimos ?? null) as Centimos | null,
    maxPorDia: (l?.maxPorDiaCentimos ?? null) as Centimos | null,
    segundaDesde: (l?.segundaAprobacionDesdeCentimos ?? null) as Centimos | null,
    horarios: c.horarios ?? '',
    unSoloUsuario: c.unSoloUsuario,
    entiendeElModo: false,
    motivo: '',
  };
}

const cambioDeLimite = (nuevo: number | null, actual: number | undefined): nuevo is number => nuevo !== null && nuevo !== actual;

/** ¿Cambió algún límite hacia arriba? Soltar el freno es lo que más cuidado pide. */
export function subeUnLimite(f: FormularioDeAjustes, c: ConfigDePagosDto): boolean {
  const l = limitesDeSoles(c);
  if (!l) return false;
  return (f.maxPorPago ?? 0) > l.maxPorPagoCentimos || (f.maxPorDia ?? 0) > l.maxPorDiaCentimos || (f.segundaDesde ?? 0) > l.segundaAprobacionDesdeCentimos;
}

export const cambiaElModo = (f: FormularioDeAjustes, c: ConfigDePagosDto): boolean => f.unSoloUsuario !== c.unSoloUsuario;
const cambiaHorarios = (f: FormularioDeAjustes, c: ConfigDePagosDto): boolean => f.horarios.trim() !== (c.horarios ?? '');

/** Qué se cambió y cuántos datos son: sin ninguno no hay nada que enviar. */
export function cambiosDeAjustes(f: FormularioDeAjustes, c: ConfigDePagosDto): string[] {
  const l = limitesDeSoles(c);
  const cambios: string[] = [];
  if (cambioDeLimite(f.maxPorPago, l?.maxPorPagoCentimos)) cambios.push('máximo por pago');
  if (cambioDeLimite(f.maxPorDia, l?.maxPorDiaCentimos)) cambios.push('máximo por día');
  if (cambioDeLimite(f.segundaDesde, l?.segundaAprobacionDesdeCentimos)) cambios.push('segunda aprobación');
  if (cambiaHorarios(f, c)) cambios.push('horarios');
  if (cambiaElModo(f, c)) cambios.push('modo de un solo usuario');
  return cambios;
}

function validarLimite(valor: number | null): string | undefined {
  if (valor === null) return 'Escribe el límite.';
  if (!Number.isSafeInteger(valor) || valor <= 0) return 'El límite debe ser mayor que cero.';
  if (valor > MAXIMO_DE_LIMITE_DE_PAGO_CENTIMOS) return 'El límite es demasiado alto.';
  return undefined;
}

export function validarAjustes(f: FormularioDeAjustes, c: ConfigDePagosDto): ErroresDeAjustes {
  const e: ErroresDeAjustes = {};
  const por = validarLimite(f.maxPorPago);
  const dia = validarLimite(f.maxPorDia);
  const segunda = validarLimite(f.segundaDesde);
  if (por) e.maxPorPago = por;
  if (dia) e.maxPorDia = dia;
  if (segunda) e.segundaDesde = segunda;
  if (f.horarios.trim().length > MAXIMO_DE_HORARIOS) e.horarios = `Los horarios admiten hasta ${MAXIMO_DE_HORARIOS} caracteres.`;
  if (cambiaElModo(f, c) && f.unSoloUsuario && !f.entiendeElModo) e.entiendeElModo = 'Para activar este modo confirma que lo entiendes.';
  const motivo = f.motivo.trim();
  if (!motivo) e.motivo = 'Indica el motivo del cambio.';
  else if (motivo.length > MAXIMO_DE_MOTIVO_DE_PAGO) e.motivo = `El motivo admite hasta ${MAXIMO_DE_MOTIVO_DE_PAGO} caracteres.`;
  if (Object.keys(e).length === 0 && cambiosDeAjustes(f, c).length === 0) e.general = 'No cambiaste nada.';
  return e;
}

/** Argumentos de `pagos_config_cambiar`: solo lo que cambió. Cambiar el modo lleva siempre su confirmación explícita. */
export function argumentosDeAjustes(f: FormularioDeAjustes, c: ConfigDePagosDto): CambiarConfigDePagosArgs {
  const l = limitesDeSoles(c);
  const args: CambiarConfigDePagosArgs = { motivo: f.motivo.trim() };
  let conLimites = false;
  if (cambioDeLimite(f.maxPorPago, l?.maxPorPagoCentimos)) { args.maxPorPagoCentimos = f.maxPorPago; conLimites = true; }
  if (cambioDeLimite(f.maxPorDia, l?.maxPorDiaCentimos)) { args.maxPorDiaCentimos = f.maxPorDia; conLimites = true; }
  if (cambioDeLimite(f.segundaDesde, l?.segundaAprobacionDesdeCentimos)) { args.segundaAprobacionDesdeCentimos = f.segundaDesde; conLimites = true; }
  if (conLimites) args.moneda = MONEDA_DE_LOS_LIMITES;
  if (cambiaHorarios(f, c)) args.horarios = f.horarios.trim() || null;
  if (cambiaElModo(f, c)) { args.unSoloUsuario = f.unSoloUsuario; args.confirmaModoDeUnSoloUsuario = true; }
  return args;
}

/** Los límites de dólares existen pero no se ofrecen: el formulario solo trabaja en soles. */
export const hayLimitesEnDolares = (c: Pick<ConfigDePagosDto, 'monedas'>): boolean => c.monedas.some((m) => m.moneda === 'USD');
