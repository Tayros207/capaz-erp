import { describe, expect, it } from 'vitest';
import type { GrupoDeDeudaDto } from '@capaz/shared';
import { FILTROS_VACIOS } from './logica.ts';
import {
  accionDeAbono, argumentosDeVista, avanceDeDeuda, conPuntos, cuentaYMedio, cuentasYMedios, enLista, esAdelanto, esDescripcionAutomatica, loQueDebe, rutaDeFila, rutaParaAbonar,
  textoDePagos, textosDeMovimiento, vistaDe, detalleDeTrabajo, esFilaDeTrabajo, renglonesDeProductos, tituloDeQuitar,
} from './logica-movimientos.ts';

const base = { tipo: 'ingreso' as const, descripcion: null, contactoNombre: null, deudaId: null };
const abono = { ...base, deudaId: 'd1', contactoNombre: 'Imprenta Lima', deudaCodigo: 'CXC-2026-0166', deudaConcepto: 'Banner 3x2 con ojales' };
const grupo = (extra: Partial<GrupoDeDeudaDto> = {}): GrupoDeDeudaDto => ({
  tipo: 'por_cobrar', pagos: 2, sumaCentimos: 40_000, pagosEnTotal: 2, cuentas: ['Caja'], medios: ['efectivo'], totalCentimos: 100_000, saldoCentimos: 40_000, ...extra,
});

describe('qué dice cada fila', () => {
  it('un abono con descripción automática: quién arriba y «Abono · concepto · código» abajo', () => {
    expect(textosDeMovimiento({ ...abono, descripcion: 'Abono de CXC-2026-0166' })).toEqual({ titulo: 'Imprenta Lima', detalle: 'Abono · Banner 3x2 con ojales · CXC-2026-0166' });
    expect(textosDeMovimiento(abono)).toEqual({ titulo: 'Imprenta Lima', detalle: 'Abono · Banner 3x2 con ojales · CXC-2026-0166' });
  });

  it('un adelanto dice «Adelanto»', () => {
    expect(textosDeMovimiento({ ...abono, descripcion: 'Adelanto de CXC-2026-0166' }).detalle).toBe('Adelanto · Banner 3x2 con ojales · CXC-2026-0166');
    expect(textosDeMovimiento({ ...abono, tipo: 'egreso', descripcion: 'Adelanto de CXP-2026-0003', deudaCodigo: 'CXP-2026-0003' }).detalle).toBe('Adelanto · Banner 3x2 con ojales · CXP-2026-0003');
  });

  it('lo escrito a mano en un abono no se pierde: va junto al concepto', () => {
    expect(textosDeMovimiento({ ...abono, descripcion: '  Pagó la señora en mostrador ' }).detalle).toBe('Pagó la señora en mostrador · Banner 3x2 con ojales · CXC-2026-0166');
  });

  it('sin código ni concepto (API anterior) el detalle es la descripción tal cual, sin «undefined»', () => {
    const viejo = { ...base, deudaId: 'd1', contactoNombre: 'Imprenta Lima', descripcion: 'Abono de CXC-2026-0166' };
    expect(textosDeMovimiento(viejo)).toEqual({ titulo: 'Imprenta Lima', detalle: 'Abono de CXC-2026-0166' });
    expect(textosDeMovimiento({ ...viejo, descripcion: null, deudaCodigo: undefined, deudaConcepto: undefined })).toEqual({ titulo: 'Imprenta Lima', detalle: null });
  });

  it('las partes vacías no dejan « · » colgando', () => {
    expect(textosDeMovimiento({ ...abono, deudaConcepto: '  ' }).detalle).toBe('Abono · CXC-2026-0166');
    expect(textosDeMovimiento({ ...abono, deudaCodigo: null }).detalle).toBe('Abono · Banner 3x2 con ojales');
  });

  it('un abono sin contacto toma de título la primera parte del detalle', () => {
    expect(textosDeMovimiento({ ...abono, contactoNombre: null })).toEqual({ titulo: 'Abono', detalle: 'Banner 3x2 con ojales · CXC-2026-0166' });
  });

  it('sin deuda: el contacto arriba y la descripción abajo; sin contacto, la descripción arriba; sin nada, el tipo', () => {
    expect(textosDeMovimiento({ ...base, contactoNombre: 'José', descripcion: 'Tinta' })).toEqual({ titulo: 'José', detalle: 'Tinta' });
    expect(textosDeMovimiento({ ...base, contactoNombre: 'José' })).toEqual({ titulo: 'José', detalle: null });
    expect(textosDeMovimiento({ ...base, descripcion: 'Transferencia a BCP' })).toEqual({ titulo: 'Transferencia a BCP', detalle: null });
    expect(textosDeMovimiento(base)).toEqual({ titulo: 'Ingreso', detalle: null });
    expect(textosDeMovimiento({ ...base, tipo: 'egreso', descripcion: '   ' })).toEqual({ titulo: 'Egreso', detalle: null });
  });

  it('reconoce las descripciones que pone el sistema', () => {
    expect(esDescripcionAutomatica('Abono de CXP-2026-0001')).toBe(true);
    expect(esDescripcionAutomatica('Abono de la señora')).toBe(false);
    expect(esAdelanto('Adelanto de CXC-2026-0001')).toBe(true);
    expect(esAdelanto('Adelanto para el banner')).toBe(false);
    expect(conPuntos([null, ' a ', undefined, '', 'b'])).toBe('a · b');
    expect(conPuntos([null])).toBeNull();
  });
});

describe('cuenta y medio', () => {
  it('la cuenta arriba y el medio abajo; sin medio en una transferencia o si se llaman igual', () => {
    expect(cuentaYMedio({ cuentaNombre: 'Caja', medioDePago: 'efectivo', transferenciaId: null })).toEqual({ cuenta: 'Caja', medio: 'Efectivo' });
    expect(cuentaYMedio({ cuentaNombre: 'Caja', medioDePago: 'efectivo', transferenciaId: 't1' })).toEqual({ cuenta: 'Caja', medio: null });
    expect(cuentaYMedio({ cuentaNombre: 'yape ', medioDePago: 'yape', transferenciaId: null })).toEqual({ cuenta: 'yape ', medio: null });
  });
});

describe('vista «Por trabajo»', () => {
  it('la vista sale de la dirección y «Por trabajo» pide agrupar solo lo vigente', () => {
    expect(vistaDe(null)).toBe('trabajo');
    expect(vistaDe('pagos')).toBe('pagos');
    expect(vistaDe('otra')).toBe('trabajo');
    expect(argumentosDeVista({ ...FILTROS_VACIOS, estado: 'todos', cuentaId: 'c1' }, 'trabajo', 25, 'x')).toEqual({ limite: 25, estado: 'activos', cuentaId: 'c1', cursor: 'x', agrupar: true });
    expect(argumentosDeVista({ ...FILTROS_VACIOS, estado: 'todos' }, 'pagos', 25)).toEqual({ limite: 25, estado: 'todos' });
  });

  it('listas en español y cuentas con medios', () => {
    expect(enLista([])).toBe('');
    expect(enLista(['Efectivo'])).toBe('Efectivo');
    expect(enLista(['Efectivo', 'Yape'])).toBe('Efectivo y Yape');
    expect(enLista(['Caja', 'BCP', 'Yape'])).toBe('Caja, BCP y Yape');
    expect(cuentasYMedios({ cuentas: ['BCP Soles', 'Caja'], medios: ['efectivo', 'yape'] })).toEqual({ cuentas: 'BCP Soles y Caja', medios: 'Efectivo y Yape' });
    expect(cuentasYMedios({ cuentas: ['Yape'], medios: ['yape'] })).toEqual({ cuentas: 'Yape', medios: null });
  });

  it('cuántos pagos: con más pagos fuera de los filtros, también cuántos en total', () => {
    expect(textoDePagos({ pagos: 1, pagosEnTotal: 1 })).toBe('1 pago');
    expect(textoDePagos({ pagos: 3, pagosEnTotal: 3 })).toBe('3 pagos');
    expect(textoDePagos({ pagos: 2, pagosEnTotal: 5 })).toBe('2 pagos · 5 en total');
  });

  it('avance del cobro: pagado de total, lo que falta y la barra nunca llena con algo pendiente', () => {
    expect(avanceDeDeuda(grupo())).toEqual({ pagado: 'S/ 600.00', total: 'S/ 1,000.00', falta: 'S/ 400.00', porcentaje: 60 });
    expect(avanceDeDeuda(grupo({ saldoCentimos: 0 }))).toEqual({ pagado: 'S/ 1,000.00', total: 'S/ 1,000.00', falta: null, porcentaje: 100 });
    expect(avanceDeDeuda(grupo({ totalCentimos: 1_000, saldoCentimos: 1 }))?.porcentaje).toBe(99);
    expect(avanceDeDeuda(grupo({ totalCentimos: null, saldoCentimos: null }))).toBeNull();
  });

  it('«Cobrar» o «Pagar» solo con saldo, deuda visible y permiso de abonar', () => {
    expect(accionDeAbono(grupo(), true)).toBe('Cobrar');
    expect(accionDeAbono(grupo({ tipo: 'por_pagar' }), true)).toBe('Pagar');
    expect(accionDeAbono(grupo(), false)).toBeNull();
    expect(accionDeAbono(grupo({ saldoCentimos: 0 }), true)).toBeNull();
    expect(accionDeAbono(grupo({ totalCentimos: null, saldoCentimos: null }), true)).toBeNull();
    expect(rutaParaAbonar('d1')).toBe('/m/registro/deudas/d1?nuevo=abono');
  });

  it('una fila «Por trabajo» abre la deuda; si no se puede ver la deuda o es suelta, el movimiento', () => {
    expect(rutaDeFila({ id: 'm1', deudaId: 'd1', grupo: grupo() })).toBe('/m/registro/deudas/d1');
    expect(rutaDeFila({ id: 'm1', deudaId: 'd1', grupo: grupo({ pagos: 1, pagosEnTotal: 1 }) })).toBe('/m/registro/deudas/d1');
    expect(rutaDeFila({ id: 'm1', deudaId: 'd1', grupo: grupo({ totalCentimos: null, saldoCentimos: null }) })).toBe('/m/registro/movimientos/m1');
    expect(rutaDeFila({ id: 'm1', deudaId: 'd1', grupo: null })).toBe('/m/registro/movimientos/m1');
    expect(rutaDeFila({ id: 'm2', deudaId: null })).toBe('/m/registro/movimientos/m2');
  });
});

describe('de qué trabajo es una fila «Por trabajo»', () => {
  it('un cobro importado dice el trabajo antes del pedido y la deuda', () => {
    expect(detalleDeTrabajo({ descripcion: 'Cobro: 400 troquelados de sobres', deudaConcepto: 'Pedido PED-SF-2026-0012', deudaCodigo: 'CXC-2026-0100' }))
      .toBe('400 troquelados de sobres · Pedido PED-SF-2026-0012 · CXC-2026-0100');
  });

  it('los demás abonos dicen el concepto y el código', () => {
    expect(detalleDeTrabajo({ descripcion: 'Cobro al confirmar el pedido', deudaConcepto: 'Pedido PED-PRI-2026-0031', deudaCodigo: 'CXC-2026-0166' }))
      .toBe('Pedido PED-PRI-2026-0031 · CXC-2026-0166');
    expect(detalleDeTrabajo({ descripcion: null, deudaConcepto: '500 volantes', deudaCodigo: null })).toBe('500 volantes');
  });
});

describe('productos a la vista y mandar a la papelera', () => {
  const linea = (descripcion: string) => ({ id: descripcion, orden: 0, productoId: null, descripcion, unidad: 'millar', cantidadMilesimas: 2000, precioUnitarioMilesimas: 300_000, subtotalCentimos: 60_000 });

  it('un solo producto: qué, cuánto y a qué precio (el importe ya es el monto de la fila)', () => {
    expect(renglonesDeProductos([linea('Papel couché')])).toEqual({ renglones: ['Papel couché · 2 millar × S/ 300.00'], restantes: 0 });
  });

  it('con varios, cada uno con su importe; salen tres y se dice cuántos quedan', () => {
    const r = renglonesDeProductos(['A', 'B', 'C', 'D', 'E'].map(linea));
    expect(r.renglones).toHaveLength(3);
    expect(r.renglones[0]).toBe('A · 2 millar × S/ 300.00 = S/ 600.00');
    expect(r.restantes).toBe(2);
    expect(renglonesDeProductos([])).toEqual({ renglones: [], restantes: 0 });
  });

  it('una fila «Por trabajo» pide elegir (un pago o todo); una suelta va directo', () => {
    expect(esFilaDeTrabajo({ grupo: grupo() })).toBe(true);
    expect(esFilaDeTrabajo({ grupo: grupo({ pagos: 1 }) })).toBe(true);
    expect(esFilaDeTrabajo({ grupo: null })).toBe(false);
  });

  it('el título dice qué se va: monto y quién; de una transferencia, sus dos partes', () => {
    const egreso = { ...base, tipo: 'egreso' as const, contactoNombre: 'Layli Zuñiga', montoCentimos: 60_000, transferenciaId: null };
    expect(tituloDeQuitar(egreso)).toBe('A la papelera: egreso de S/ 600.00 · Layli Zuñiga');
    expect(tituloDeQuitar({ ...egreso, transferenciaId: 't1' })).toBe('A la papelera: transferencia de S/ 600.00 (sus dos partes)');
  });
});

describe('lo que ya debe quien está pagando', () => {
  it('suma los saldos y pone primero la cuenta que vence antes', () => {
    const debe = loQueDebe([
      { id: 'sin-fecha', saldoCentimos: 1_000, venceEn: null },
      { id: 'despues', saldoCentimos: 2_000, venceEn: '2026-12-30' },
      { id: 'antes', saldoCentimos: 500, venceEn: '2026-11-02' },
    ]);
    expect(debe.totalCentimos).toBe(3_500);
    expect(debe.cuentas.map((c) => c.id)).toEqual(['antes', 'despues', 'sin-fecha']);
  });

  it('sin cuentas abiertas no debe nada', () => {
    expect(loQueDebe([])).toEqual({ totalCentimos: 0, cuentas: [] });
  });
});
