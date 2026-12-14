// Reglas de los precios de proveedor. Puras: todo en enteros (milésimas), sin decimales en `number`.

/** Unidad o presentación comparable: sin espacios de sobra y en minúsculas. */
export const normalizarPresentacion = (texto: string): string => texto.replace(/\s+/g, ' ').trim().toLowerCase();

/** Precio de una unidad del producto en diezmilésimas de la moneda (90.000 por 500 → 1800 = 0.1800), redondeado. */
export function porUnidadDiezmilesimas(precioMilesimas: number, contenidoMilesimas: number): number {
  const contenido = BigInt(contenidoMilesimas);
  return Number((BigInt(precioMilesimas) * 10_000n + contenido / 2n) / contenido);
}

export type ContenidoResuelto = { ok: true; presentacion: string; contenidoMilesimas: number } | { ok: false; motivo: string };

export type DatosDeContenido = {
  unidadBase: string;
  presentacion?: string | undefined;
  contenidoMilesimas?: number | undefined;
  /** Las otras unidades del producto («resma» = 500 pliegos). */
  unidades: ReadonlyArray<{ unidad: string; factorMilesimas: number }>;
};

/**
 * Cuánto trae la presentación, en la unidad del producto. La unidad base vale 1. Otra presentación usa lo escrito o
 * su equivalencia en la ficha del producto; sin ninguna de las dos no se adivina: saldría un costo por unidad falso.
 */
export function resolverContenido(d: DatosDeContenido): ContenidoResuelto {
  const base = normalizarPresentacion(d.unidadBase);
  const presentacion = normalizarPresentacion(d.presentacion ?? d.unidadBase);
  if (presentacion === base) {
    if (d.contenidoMilesimas !== undefined && d.contenidoMilesimas !== 1000) {
      return { ok: false, motivo: `«${presentacion}» es la unidad del producto: trae 1. Si lo venden en paquete, ponle otro nombre a la presentación.` };
    }
    return { ok: true, presentacion, contenidoMilesimas: 1000 };
  }
  const contenidoMilesimas = d.contenidoMilesimas ?? d.unidades.find((u) => normalizarPresentacion(u.unidad) === presentacion)?.factorMilesimas;
  if (contenidoMilesimas === undefined) return { ok: false, motivo: `Indica cuántos «${base}» trae un(a) «${presentacion}».` };
  return { ok: true, presentacion, contenidoMilesimas };
}
