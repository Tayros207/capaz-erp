import { describe, expect, it } from 'vitest';
import { formatearSoles, type ConfigDePagosDto } from '@capaz/shared';
import { ajustesIniciales, argumentosDeAjustes, AVISO_DE_UN_SOLO_USUARIO, cambiosDeAjustes, subeUnLimite, validarAjustes } from './logica-ajustes.ts';

const config: ConfigDePagosDto = {
  unSoloUsuario: false,
  horarios: 'Martes y viernes a las 11 a. m.',
  monedas: [
    { moneda: 'PEN', maxPorPagoCentimos: 100_000, maxPorDiaCentimos: 300_000, segundaAprobacionDesdeCentimos: 50_000 },
    { moneda: 'USD', maxPorPagoCentimos: 100_000, maxPorDiaCentimos: 300_000, segundaAprobacionDesdeCentimos: 50_000 },
  ],
  actualizadoPor: null,
  actualizadoEn: null,
};
const base = () => ({ ...ajustesIniciales(config), motivo: 'Subimos el volumen de compras' });

describe('ajustes de pagos', () => {
  it('parte de los límites en soles de la empresa, en céntimos', () => {
    expect(ajustesIniciales(config)).toMatchObject({ maxPorPago: 100_000, maxPorDia: 300_000, segundaDesde: 50_000, horarios: 'Martes y viernes a las 11 a. m.', unSoloUsuario: false, motivo: '' });
  });

  it('los límites se ven con el formato de soles y sin decimales flotantes', () => {
    expect(formatearSoles(123_450)).toBe('S/ 1,234.50');
    expect(formatearSoles(100_000)).toBe('S/ 1,000.00');
  });

  it('sin cambios y sin motivo, pide el motivo; con motivo y sin cambios, dice que no cambió nada', () => {
    expect(validarAjustes(ajustesIniciales(config), config).motivo).toBe('Indica el motivo del cambio.');
    expect(validarAjustes(base(), config)).toEqual({ general: 'No cambiaste nada.' });
  });

  it('manda solo los límites que cambiaron, con la moneda', () => {
    const f = { ...base(), maxPorPago: 150_050 as never };
    expect(validarAjustes(f, config)).toEqual({});
    expect(argumentosDeAjustes(f, config)).toEqual({ motivo: 'Subimos el volumen de compras', moneda: 'PEN', maxPorPagoCentimos: 150_050 });
    expect(cambiosDeAjustes(f, config)).toEqual(['máximo por pago']);
  });

  it('reconoce cuando se sube un límite y cuando solo se baja', () => {
    expect(subeUnLimite({ ...base(), maxPorDia: 500_000 as never }, config)).toBe(true);
    expect(subeUnLimite({ ...base(), maxPorDia: 200_000 as never }, config)).toBe(false);
  });

  it('un límite en cero, vacío o descomunal se rechaza', () => {
    expect(validarAjustes({ ...base(), maxPorPago: 0 as never }, config).maxPorPago).toMatch(/mayor que cero/);
    expect(validarAjustes({ ...base(), maxPorDia: null }, config).maxPorDia).toBe('Escribe el límite.');
    expect(validarAjustes({ ...base(), segundaDesde: 100_000_000_001 as never }, config).segundaDesde).toMatch(/demasiado alto/);
  });

  it('los horarios en blanco se mandan como null (se quitan)', () => {
    expect(argumentosDeAjustes({ ...base(), horarios: '  ' }, config)).toEqual({ motivo: 'Subimos el volumen de compras', horarios: null });
  });

  it('activar el modo de un solo usuario exige entenderlo y manda la confirmación explícita', () => {
    const f = { ...base(), unSoloUsuario: true };
    expect(validarAjustes(f, config).entiendeElModo).toMatch(/confirma/);
    const ok = { ...f, entiendeElModo: true };
    expect(validarAjustes(ok, config)).toEqual({});
    expect(argumentosDeAjustes(ok, config)).toEqual({ motivo: 'Subimos el volumen de compras', unSoloUsuario: true, confirmaModoDeUnSoloUsuario: true });
  });

  it('desactivar el modo no pide la casilla, pero sí lleva la confirmación que exige el servidor', () => {
    const activo = { ...config, unSoloUsuario: true };
    const f = { ...ajustesIniciales(activo), unSoloUsuario: false, motivo: 'Entró otra persona' };
    expect(validarAjustes(f, activo)).toEqual({});
    expect(argumentosDeAjustes(f, activo)).toMatchObject({ unSoloUsuario: false, confirmaModoDeUnSoloUsuario: true });
  });

  it('el aviso permanente dice exactamente lo acordado', () => {
    expect(AVISO_DE_UN_SOLO_USUARIO).toBe('Modo de un solo usuario activado: una misma persona programa, aprueba y paga. Los límites siguen valiendo.');
  });
});
