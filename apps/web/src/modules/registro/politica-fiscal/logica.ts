import { NOMBRES_DE_REGIMEN, politicaFiscalSchema, TASAS_DE_PAGO_A_CUENTA, type PoliticaFiscal, type ReglaDeSerie } from '@capaz/shared';

// Lo que se puede decir de la política sin pantalla: cómo se describe, cuál es la renta que rige y qué falta para guardarla.

const sinCeros = (n: number) => String(n / 1000);

/** El pago a cuenta de renta que rige: el de la empresa o, si no puso uno, el del régimen. `null` en el Nuevo RUS (cuota fija). */
export function rentaQueRige(p: Pick<PoliticaFiscal, 'regimen' | 'tasaDeRentaMilesimas'>): number | null {
  return p.regimen === 'nrus' ? null : (p.tasaDeRentaMilesimas ?? TASAS_DE_PAGO_A_CUENTA[p.regimen]);
}

/** «MYPE Tributario · IGV 18 % · renta 1 % · se declara hasta 12 meses después». */
export function describirPolitica(p: PoliticaFiscal): string {
  const renta = rentaQueRige(p);
  return [
    NOMBRES_DE_REGIMEN[p.regimen],
    `IGV ${sinCeros(p.tasaIgvMilesimas)} %`,
    renta === null ? 'renta: cuota fija' : `renta ${sinCeros(renta)} %`,
    `se declara hasta ${p.mesesParaUsarCredito} ${p.mesesParaUsarCredito === 1 ? 'mes' : 'meses'} después de emitir`,
  ].join(' · ');
}

export const reglaNueva = (): ReglaDeSerie => ({ prefijo: '', tipo: '01' });

/** Las reglas con el prefijo en mayúsculas y sin las que quedaron vacías ni repetidas (gana la primera). */
export function reglasLimpias(reglas: readonly ReglaDeSerie[]): ReglaDeSerie[] {
  const vistas = new Set<string>();
  return reglas
    .map((r) => ({ ...r, prefijo: r.prefijo.trim().toUpperCase() }))
    .filter((r) => r.prefijo !== '' && !vistas.has(r.prefijo) && !!vistas.add(r.prefijo));
}

/** Lo que impide guardar, en palabras de la pantalla; vacío si está bien. */
export function problemasDeLaPolitica(p: PoliticaFiscal): string[] {
  const r = politicaFiscalSchema.safeParse({ ...p, reglasDeSerie: reglasLimpias(p.reglasDeSerie) });
  return r.success ? [] : [...new Set(r.error.issues.map((i) => i.message))];
}
