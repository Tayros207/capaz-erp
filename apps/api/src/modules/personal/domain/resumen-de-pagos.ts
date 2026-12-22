import type { MedioDePagoAlPersonal, PagoAlPersonalDto, ResumenDePagosAlPersonalDto } from '@capaz/shared';

// El resumen de un período, puro: suma los pagos ya pagados, por persona y por medio. Sin base ni framework.

type Suma = { cantidad: number; totalCentimos: number };
type PorPersona = ResumenDePagosAlPersonalDto['porPersona'][number];

function porPersona(pagos: readonly PagoAlPersonalDto[]): PorPersona[] {
  const mapa = new Map<string, PorPersona>();
  for (const p of pagos) {
    const f = mapa.get(p.colaboradorId) ?? { colaboradorId: p.colaboradorId, nombre: p.colaboradorNombre, documento: p.colaboradorDocumento, pagos: 0, baseCentimos: 0, extrasCentimos: 0, descuentosCentimos: 0, entregadoCentimos: 0 };
    mapa.set(p.colaboradorId, {
      ...f,
      pagos: f.pagos + 1,
      baseCentimos: f.baseCentimos + p.baseCentimos,
      extrasCentimos: f.extrasCentimos + p.extrasCentimos,
      descuentosCentimos: f.descuentosCentimos + p.descuentosCentimos,
      entregadoCentimos: f.entregadoCentimos + p.aPagarCentimos,
    });
  }
  return [...mapa.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
}

function porMedio(pagos: readonly PagoAlPersonalDto[]): ResumenDePagosAlPersonalDto['porMedio'] {
  const mapa = new Map<MedioDePagoAlPersonal, number>();
  for (const p of pagos) if (p.medioDePago) mapa.set(p.medioDePago, (mapa.get(p.medioDePago) ?? 0) + p.aPagarCentimos);
  return [...mapa.entries()].map(([medio, centimos]) => ({ medio, centimos })).sort((a, b) => b.centimos - a.centimos || a.medio.localeCompare(b.medio));
}

/**
 * `pagos`: los pagados del rango (por fecha de pago). Lo que salió para el personal es lo entregado en pagos más los
 * adelantos dados, menos lo que devolvieron: lo que un pago descuenta de un adelanto no salió dos veces.
 */
export function resumirPagos(e: { desde: string; hasta: string; pagos: readonly PagoAlPersonalDto[]; adelantos: Suma; devoluciones: Suma; completo: boolean }): ResumenDePagosAlPersonalDto {
  const suma = (campo: 'baseCentimos' | 'extrasCentimos' | 'descuentosCentimos' | 'aPagarCentimos') => e.pagos.reduce((s, p) => s + p[campo], 0);
  const entregadoCentimos = suma('aPagarCentimos');
  return {
    desde: e.desde,
    hasta: e.hasta,
    pagos: { cantidad: e.pagos.length, baseCentimos: suma('baseCentimos'), extrasCentimos: suma('extrasCentimos'), descuentosCentimos: suma('descuentosCentimos'), entregadoCentimos },
    adelantos: e.adelantos,
    devoluciones: e.devoluciones,
    salioCentimos: entregadoCentimos + e.adelantos.totalCentimos - e.devoluciones.totalCentimos,
    porMedio: porMedio(e.pagos),
    porPersona: porPersona(e.pagos),
    filas: [...e.pagos],
    completo: e.completo,
  };
}
