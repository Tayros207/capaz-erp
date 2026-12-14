import { describe, expect, it } from 'vitest';
import { cuadraConElTrabajo, resumirAjustes, saldoDelTrabajo, type CuentaDelTrabajo } from './cuenta-del-trabajo.js';

const cuenta = (o: Partial<CuentaDelTrabajo> = {}): CuentaDelTrabajo => ({ totalCentimos: 10_000, abonadoCentimos: 10_000, aFavorCentimos: 0, acordadoCentimos: 0, ...o });
const REF = 'produccion:abc';
const ajuste = (montoCentimos: number, origenRef: string | null = null, aFavorCentimos = 0) => ({ montoCentimos, origenRef, aFavorCentimos });

describe('cuadraConElTrabajo', () => {
  it('mismo total, rebaja acordada a mano, o cliente que pagó de más: cuadra', () => {
    expect(cuadraConElTrabajo(cuenta(), 10_000)).toBe(true);
    expect(cuadraConElTrabajo(cuenta({ totalCentimos: 9_000, acordadoCentimos: -1_000 }), 10_000)).toBe(true);
    expect(cuadraConElTrabajo(cuenta({ aFavorCentimos: 2_000 }), 8_000)).toBe(true);
    // La persona corrigió después el trabajo para que dijera lo rebajado.
    expect(cuadraConElTrabajo(cuenta({ totalCentimos: 9_000, acordadoCentimos: -1_000 }), 9_000)).toBe(true);
  });

  it('el trabajo cambió y la cuenta no: no cuadra, ni al subir ni al bajar', () => {
    expect(cuadraConElTrabajo(cuenta(), 20_000)).toBe(false);
    expect(cuadraConElTrabajo(cuenta(), 5_000)).toBe(false);
    expect(cuadraConElTrabajo(cuenta({ totalCentimos: 9_000, acordadoCentimos: -1_000 }), 20_000)).toBe(false);
  });
});

describe('saldoDelTrabajo', () => {
  it('si cuadra manda la cuenta; si no, lo que dice el trabajo menos lo cobrado', () => {
    expect(saldoDelTrabajo(cuenta({ abonadoCentimos: 4_000 }), 10_000)).toBe(6_000);
    expect(saldoDelTrabajo(cuenta({ totalCentimos: 9_000, abonadoCentimos: 9_000, acordadoCentimos: -1_000 }), 10_000)).toBe(0);
    expect(saldoDelTrabajo(cuenta(), 20_000)).toBe(10_000);
    expect(saldoDelTrabajo(cuenta(), 5_000)).toBe(0);
  });
});

describe('resumirAjustes', () => {
  it('sin ajustes no hay nada acordado ni a favor', () => {
    expect(resumirAjustes([], REF)).toEqual({ aFavorCentimos: 0, acordadoCentimos: 0 });
  });

  it('cuenta solo lo hecho a mano después del último ajuste que salió del trabajo', () => {
    expect(resumirAjustes([ajuste(-1_000)], REF)).toEqual({ aFavorCentimos: 0, acordadoCentimos: -1_000 });
    expect(resumirAjustes([ajuste(10_000, `${REF}:e2`), ajuste(-1_000)], REF)).toEqual({ aFavorCentimos: 0, acordadoCentimos: 0 });
    expect(resumirAjustes([ajuste(-500, null, 300), ajuste(10_000, `${REF}:e2`), ajuste(-1_000)], REF)).toEqual({ aFavorCentimos: 300, acordadoCentimos: -500 });
  });
});
