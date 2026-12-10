import type { MovimientoDto } from '@capaz/shared';
import { parteDe, sumarMontos } from './desglose.ts';
import type { Extras } from './extras.ts';

// Lo que falta en lo anotado antes de mandárselo al contador. Lo usan la pantalla (solo con los movimientos) y el Excel.

export type Pendiente = { texto: string; veces: number | null; centimos: number | null; parte: number | null };

type Contexto = Partial<Pick<Extras, 'fiscal' | 'documentos' | 'facturas'>>;

const aviso = (texto: string): Pendiente => ({ texto, veces: null, centimos: null, parte: null });

/** Una fila con cuántos, cuánto y qué parte son de su tipo; sin ninguno, no sale. */
function grupo(texto: string, lista: readonly MovimientoDto[], de: readonly MovimientoDto[]): Pendiente[] {
  if (lista.length === 0) return [];
  return [{ texto, veces: lista.length, centimos: sumarMontos(lista), parte: parteDe(sumarMontos(lista), sumarMontos(de)) }];
}

/** Los cuatro huecos de un tipo de movimiento: quién, su documento, el medio de pago y la categoría. */
function huecos(lista: readonly MovimientoDto[], ingreso: boolean, documentos: Contexto['documentos']): Pendiente[] {
  const [quien, plural] = ingreso ? ['cliente', 'Ingresos'] : ['proveedor', 'Egresos'];
  const importados = lista.filter((m) => m.origen === 'importacion' && m.medioDePago === 'otro');
  return [
    ...grupo(`${plural} traídos de otro sistema, sin medio de pago (no se sabe si fue efectivo, Yape o banco)`, importados, lista),
    ...grupo(`${plural} sin ${quien} anotado`, lista.filter((m) => !m.contactoId), lista),
    ...grupo(`${plural} de ${quien}s sin RUC ni DNI`, documentos ? lista.filter((m) => m.contactoId && !documentos.get(m.contactoId)) : [], lista),
    ...grupo(`${plural} con medio de pago «Otro»`, lista.filter((m) => m.medioDePago === 'otro' && !importados.includes(m)), lista),
    ...grupo(`${plural} sin categoría`, lista.filter((m) => !m.categoriaId), lista),
  ];
}

/** `movimientos` sin transferencias. Lo que depende de otros módulos solo se revisa si se pudo leer. */
export function pendientesDeCompletar(movimientos: readonly MovimientoDto[], { fiscal, documentos, facturas }: Contexto = {}): Pendiente[] {
  const entran = movimientos.filter((m) => m.tipo === 'ingreso');
  const salen = movimientos.filter((m) => m.tipo === 'egreso');
  return [
    ...(fiscal && (!fiscal.razonSocial?.trim() || !fiscal.ruc) ? [aviso('Tu razón social y tu RUC: anótalos en Ajustes › Empresa')] : []),
    ...(entran.length > 0 && salen.length === 0 ? [aviso('No hay ningún egreso anotado en el mes (compras, sueldos, alquiler, servicios)')] : []),
    ...(facturas && facturas.length === 0 ? [aviso('No hay facturas de compra registradas en Compras')] : []),
    ...huecos(entran, true, documentos),
    ...huecos(salen, false, documentos),
  ];
}
