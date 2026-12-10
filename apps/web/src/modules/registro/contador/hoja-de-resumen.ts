import type { DeudaDto, MovimientoDto } from '@capaz/shared';
import type { FilaDeHoja, Hoja } from '../../../shared/formato/xlsx/libro.ts';
import { ETIQUETA_DE_MEDIO } from '../logica.ts';
import type { Extras } from './extras.ts';
import { seccion, seccionDeCobrosPorVenta, seccionDeCompras, seccionDePendientes, seccionDeSaldos, seccionDeVentas } from './secciones-de-control.ts';
import { cortarMovimientos, deudasPorContacto, diasDeAtraso, movimientosPorContacto, parteDe, sinTransferencias, sumarMontos, sumarSaldos, type Corte } from './desglose.ts';

// La primera hoja del Excel del mes: las cifras y de qué están hechas. Cada fila dice cuántos, cuánto y qué parte es.

const A_LA_VISTA = 10;

/** Los primeros diez y, en una fila, la suma de los demás: así la sección sigue cuadrando con su total. */
function primeros(cortes: readonly Corte[]): Corte[] {
  const resto = cortes.slice(A_LA_VISTA);
  if (resto.length <= 1) return [...cortes];
  const demas = { nombre: `Los demás (${resto.length})`, veces: resto.reduce((s, c) => s + c.veces, 0), centimos: resto.reduce((s, c) => s + c.centimos, 0) };
  return [...cortes.slice(0, A_LA_VISTA), demas];
}

/** Promedio y el más grande (con quién), solo si hubo alguno: una fila en cero no le dice nada al contador. */
function extremos(l: readonly MovimientoDto[], nombre: string, sinNadie: string): FilaDeHoja[] {
  if (l.length === 0) return [];
  const mayor = l.reduce((a, m) => (m.montoCentimos > a.montoCentimos ? m : a));
  return [[`${nombre} promedio`, null, Math.round(sumarMontos(l) / l.length), null], [`${nombre} más grande · ${mayor.contactoNombre ?? sinNadie}`, null, mayor.montoCentimos, null]];
}

function cifras(entran: readonly MovimientoDto[], salen: readonly MovimientoDto[]): FilaDeHoja[] {
  const entro = sumarMontos(entran);
  const salio = sumarMontos(salen);
  return [
    { seccion: 'El mes en cifras' },
    ['Entró', entran.length, entro, null], ['Salió', salen.length, salio, null], ['Quedó', null, entro - salio, null],
    ...extremos(entran, 'Ingreso', 'sin cliente'), ...extremos(salen, 'Egreso', 'sin proveedor'),
  ];
}

function pendiente(deudas: readonly DeudaDto[], tipo: DeudaDto['tipo'], hoy: string): FilaDeHoja[] {
  const lista = deudas.filter((d) => d.tipo === tipo);
  const total = sumarSaldos(lista);
  const cobrar = tipo === 'por_cobrar';
  const tramo = (nombre: string, entra: (d: DeudaDto) => boolean): Corte => {
    const l = lista.filter(entra);
    return { nombre, veces: l.length, centimos: sumarSaldos(l) };
  };
  const atraso = (d: DeudaDto) => diasDeAtraso(d, hoy) ?? 0;
  const tramos = [
    tramo('Vencido hace 1 a 30 días', (d) => d.vencida && atraso(d) <= 30),
    tramo('Vencido hace 31 a 90 días', (d) => d.vencida && atraso(d) > 30 && atraso(d) <= 90),
    tramo('Vencido hace más de 90 días', (d) => d.vencida && atraso(d) > 90),
    tramo('Todavía no vence', (d) => !d.vencida && d.venceEn !== null),
    tramo('Sin fecha de vencimiento', (d) => !d.vencida && d.venceEn === null),
  ].filter((t) => t.veces > 0);
  return [
    { seccion: `${cobrar ? 'Te deben' : 'Debes'} (al día de la descarga)` },
    ['Total pendiente', lista.length, total, null],
    ...tramos.map((t) => [t.nombre, t.veces, t.centimos, parteDe(t.centimos, total)]),
    ...seccion(cobrar ? 'Quiénes más te deben' : 'A quiénes más debes', primeros(deudasPorContacto(lista)), total),
  ];
}

type DelResumen = { movimientos: readonly MovimientoDto[]; deudas: readonly DeudaDto[]; extras: Extras; notas: string[]; hoy: string; rango: { desde: string; hasta: string } };

export function hojaDeResumen({ movimientos, deudas, extras, notas, hoy, rango }: DelResumen): Hoja {
  const reales = sinTransferencias(movimientos);
  const entran = reales.filter((m) => m.tipo === 'ingreso');
  const salen = reales.filter((m) => m.tipo === 'egreso');
  const entro = sumarMontos(entran);
  const salio = sumarMontos(salen);
  const categoria = (m: MovimientoDto) => m.categoriaNombre ?? 'Sin categoría';
  const medio = (m: MovimientoDto) => ETIQUETA_DE_MEDIO[m.medioDePago];
  return {
    nombre: 'Resumen',
    titulo: 'Resumen del mes',
    notas,
    sinFiltro: true,
    columnas: [{ titulo: 'Concepto', tipo: 'texto', ancho: 48 }, { titulo: 'Cantidad', tipo: 'entero', ancho: 11 }, { titulo: 'Monto', tipo: 'soles', ancho: 18 }, { titulo: '% del total', tipo: 'porcentaje', ancho: 12 }],
    filas: [
      ...cifras(entran, salen),
      ...seccionDeSaldos(extras.saldos, movimientos),
      ...seccionDeVentas(extras),
      ...seccionDeCobrosPorVenta(entran, extras, rango),
      ...seccionDeCompras(extras),
      ...seccion('De dónde entró', cortarMovimientos(entran, categoria), entro),
      ...seccion('Cómo te pagaron', cortarMovimientos(entran, medio), entro),
      ...seccion('Quiénes te pagaron más', primeros(movimientosPorContacto(entran, 'por_cobrar')), entro),
      ...seccion('En qué se gastó', cortarMovimientos(salen, categoria), salio),
      ...seccion('Cómo pagaste', cortarMovimientos(salen, medio), salio),
      ...seccion('A quiénes pagaste más', primeros(movimientosPorContacto(salen, 'por_pagar')), salio),
      ...pendiente(deudas, 'por_cobrar', hoy),
      ...pendiente(deudas, 'por_pagar', hoy),
      ...seccionDePendientes(reales, extras),
    ],
  };
}
