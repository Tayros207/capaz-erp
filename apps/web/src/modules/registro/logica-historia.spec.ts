import { describe, expect, it } from 'vitest';
import type { AjusteDeDeudaDto, DeudaConAbonosDto, MovimientoDto } from '@capaz/shared';
import { avisoDePagoRepetido, historiaDeLaDeuda, pagoRepetido, tienePagosVigentes } from './logica-historia.ts';

// Ayudantes de prueba: una deuda, sus abonos y sus ajustes armados a mano.

let n = 0;
function abonoDePrueba(extra: Partial<MovimientoDto> = {}): MovimientoDto {
  n += 1;
  return {
    id: `m${n}`, codigo: `MOV-2026-${String(n).padStart(6, '0')}`, numero: n, anio: 2026, tipo: 'ingreso', fecha: '2026-03-02', montoCentimos: 10_000,
    cuentaId: 'caja', cuentaNombre: 'Caja', categoriaId: null, categoriaNombre: null, contactoId: 'c1', contactoNombre: 'Imprenta Lima', medioDePago: 'efectivo',
    descripcion: 'Abono de CXC-2026-0007', deudaId: 'd1', deudaCodigo: 'CXC-2026-0007', deudaConcepto: 'Banner 3x2', deudaPedidoId: null, sucursalId: null, transferenciaId: null,
    corregible: false, correccionDe: null, reemplazadoPor: null, lineas: [], origen: 'teclado', estado: 'activo', anuladoEn: null, motivoAnulacion: null,
    creadoPor: 'u1', creadoEn: `${extra.fecha ?? '2026-03-02'}T15:00:00.000Z`, ...extra,
  };
}

function ajusteDePrueba(extra: Partial<AjusteDeDeudaDto>): AjusteDeDeudaDto {
  n += 1;
  return {
    id: `a${n}`, deudaId: 'd1', deudaCodigo: 'CXC-2026-0007', montoCentimos: 0, totalAnteriorCentimos: 0, totalNuevoCentimos: 0, aFavorCentimos: 0,
    motivoCodigo: 'otro', motivoTexto: null, origenRef: null, creadoPor: 'u1', creadoPorNombre: 'Dueña', creadoEn: '2026-03-03T16:00:00.000Z', ...extra,
  };
}

function deudaDePrueba(extra: Partial<DeudaConAbonosDto> = {}): DeudaConAbonosDto {
  const total = extra.totalCentimos ?? 50_000;
  const abonado = extra.abonadoCentimos ?? 0;
  return {
    id: 'd1', codigo: 'CXC-2026-0007', numero: 7, anio: 2026, tipo: 'por_cobrar', contactoId: 'c1', contactoNombre: 'Imprenta Lima', concepto: 'Banner 3x2',
    totalCentimos: total, abonadoCentimos: abonado, saldoCentimos: total - abonado, fecha: '2026-03-01', venceEn: null, vencida: false,
    estado: abonado === 0 ? 'pendiente' : abonado < total ? 'parcial' : 'pagada', origenTipo: null, origenId: null, sucursalId: null, notas: null, fijo: false,
    anuladoEn: null, motivoAnulacion: null, creadoPor: 'u1', creadoEn: '2026-03-01T15:00:00.000Z', actualizadoEn: '2026-03-01T15:00:00.000Z',
    abonos: [], ajustes: [], totalOriginalCentimos: total, aFavorCentimos: 0, ...extra,
  };
}

const ultimoQueda = (d: DeudaConAbonosDto) => historiaDeLaDeuda(d).at(-1)?.quedaCentimos;

describe('historia de la deuda', () => {
  it('sin abonos: solo «Se anotó la deuda» y queda todo', () => {
    const d = deudaDePrueba();
    expect(historiaDeLaDeuda(d)).toEqual([
      { clave: 'inicio', clase: 'inicio', dia: '2026-03-01', titulo: 'Se anotó la deuda', detalle: 'Banner 3x2', montoCentimos: 50_000, quedaCentimos: 50_000, movimientoId: null, conRecibo: false },
    ]);
    expect(tienePagosVigentes(d)).toBe(false);
    expect(ultimoQueda(d)).toBe(d.saldoCentimos);
  });

  it('con un cambio de total y un pago anulado: cada paso dice cuánto quedaba y el último coincide con el saldo', () => {
    const a1 = abonoDePrueba({ fecha: '2026-03-02', montoCentimos: 20_000 });
    const anulado = abonoDePrueba({ fecha: '2026-03-03', montoCentimos: 5_000, estado: 'anulado', motivoAnulacion: 'Se anotó dos veces', creadoEn: '2026-03-03T20:00:00.000Z' });
    const a3 = abonoDePrueba({ fecha: '2026-03-04', montoCentimos: 15_000, medioDePago: 'yape', cuentaNombre: 'BCP', descripcion: 'Pagó su hijo' });
    const subio = ajusteDePrueba({ montoCentimos: 10_000, totalAnteriorCentimos: 50_000, totalNuevoCentimos: 60_000, motivoCodigo: 'cantidad', motivoTexto: 'Dos banners más', creadoEn: '2026-03-03T16:00:00.000Z' });
    const d = deudaDePrueba({ totalCentimos: 60_000, abonadoCentimos: 35_000, totalOriginalCentimos: 50_000, abonos: [a1, anulado, a3], ajustes: [subio] });
    const h = historiaDeLaDeuda(d);
    expect(h.map((p) => [p.clase, p.titulo, p.montoCentimos, p.quedaCentimos])).toEqual([
      ['inicio', 'Se anotó la deuda', 50_000, 50_000],
      ['abono', 'Pagó', 20_000, 30_000],
      ['ajuste', 'El total subió', 10_000, 40_000],
      ['abono_anulado', 'Pago anulado (no cuenta)', 5_000, 40_000],
      ['abono', 'Pagó', 15_000, 25_000],
    ]);
    expect(h[1]).toMatchObject({ detalle: `Efectivo · Caja · ${a1.codigo}`, movimientoId: a1.id, conRecibo: true, dia: '2026-03-02' });
    expect(h[2]).toMatchObject({ detalle: 'De S/ 500.00 a S/ 600.00 · Cantidad · Dos banners más', movimientoId: null, conRecibo: false, dia: '2026-03-03' });
    expect(h[3]).toMatchObject({ detalle: `${anulado.codigo} · Se anotó dos veces`, movimientoId: anulado.id, conRecibo: false });
    expect(h[4]).toMatchObject({ detalle: `Yape · BCP · ${a3.codigo} · Pagó su hijo` });
    // El medio no se repite cuando la cuenta se llama igual.
    const enYape = abonoDePrueba({ medioDePago: 'yape', cuentaNombre: 'Yape' });
    expect(historiaDeLaDeuda(deudaDePrueba({ abonadoCentimos: 10_000, abonos: [enYape] }))[1]?.detalle).toBe(`Yape · ${enYape.codigo}`);
    expect(ultimoQueda(d)).toBe(d.saldoCentimos);
    expect(tienePagosVigentes(d)).toBe(true);
  });

  it('con adelanto, pagada y con excedente a favor: el total bajó, queda 0 y lo dice', () => {
    const adelanto = abonoDePrueba({ fecha: '2026-03-01', montoCentimos: 10_000, descripcion: 'Adelanto de CXC-2026-0007', creadoEn: '2026-03-01T15:00:01.000Z' });
    const resto = abonoDePrueba({ fecha: '2026-03-02', montoCentimos: 20_000 });
    const bajo = ajusteDePrueba({ montoCentimos: 0, totalAnteriorCentimos: 30_000, totalNuevoCentimos: 30_000, aFavorCentimos: 5_000, creadoEn: '2026-03-03T16:00:00.000Z' });
    const bajoDeVerdad = ajusteDePrueba({ montoCentimos: -5_000, totalAnteriorCentimos: 35_000, totalNuevoCentimos: 30_000, aFavorCentimos: 5_000, motivoCodigo: 'precio_acordado', creadoEn: '2026-03-03T15:00:00.000Z' });
    const d = deudaDePrueba({ totalCentimos: 30_000, abonadoCentimos: 30_000, totalOriginalCentimos: 35_000, abonos: [adelanto, resto], ajustes: [bajo, bajoDeVerdad], aFavorCentimos: 5_000 });
    const h = historiaDeLaDeuda(d);
    // El ajuste de monto cero no cuenta nada: se omite.
    expect(h.map((p) => [p.titulo, p.montoCentimos, p.quedaCentimos])).toEqual([
      ['Se anotó la deuda', 35_000, 35_000],
      ['Dejó de adelanto', 10_000, 25_000],
      ['Pagó', 20_000, 5_000],
      ['El total bajó', -5_000, 0],
    ]);
    expect(h[1]?.detalle).toBe(`Efectivo · Caja · ${adelanto.codigo}`);
    expect(h[3]?.detalle).toBe('De S/ 350.00 a S/ 300.00 · Precio acordado · Quedó a favor S/ 50.00');
    expect(ultimoQueda(d)).toBe(d.saldoCentimos);
  });

  it('una deuda por pagar habla en segunda persona y no ofrece recibo', () => {
    const adelanto = abonoDePrueba({ tipo: 'egreso', montoCentimos: 3_000, descripcion: 'Adelanto de CXP-2026-0002', fecha: '2026-03-01' });
    const pago = abonoDePrueba({ tipo: 'egreso', montoCentimos: 2_000, descripcion: 'Abono de CXP-2026-0002', fecha: '2026-03-05' });
    const d = deudaDePrueba({ tipo: 'por_pagar', codigo: 'CXP-2026-0002', totalCentimos: 8_000, abonadoCentimos: 5_000, abonos: [adelanto, pago] });
    const h = historiaDeLaDeuda(d);
    expect(h.map((p) => p.titulo)).toEqual(['Se anotó la deuda', 'Diste de adelanto', 'Pagaste']);
    expect(h.some((p) => p.conRecibo)).toBe(false);
    expect(ultimoQueda(d)).toBe(3_000);
    expect(ultimoQueda(d)).toBe(d.saldoCentimos);
  });

  it('una deuda anulada (sin pagos) termina con todo su total, igual que su saldo', () => {
    const anulado = abonoDePrueba({ estado: 'anulado', motivoAnulacion: null });
    const d = deudaDePrueba({ estado: 'anulada', abonos: [anulado] });
    const h = historiaDeLaDeuda(d);
    expect(h.at(-1)).toMatchObject({ titulo: 'Pago anulado (no cuenta)', detalle: `${anulado.codigo} · Sin motivo`, quedaCentimos: 50_000 });
    expect(ultimoQueda(d)).toBe(d.saldoCentimos);
    expect(tienePagosVigentes(d)).toBe(false);
  });

  it('un abono con fecha anterior a la deuda va igual después del inicio; el mismo día se ordena por cuándo se anotó', () => {
    const viejo = abonoDePrueba({ fecha: '2026-02-20', montoCentimos: 1_000 });
    const tarde = abonoDePrueba({ fecha: '2026-03-02', montoCentimos: 2_000, creadoEn: '2026-03-02T22:00:00.000Z' });
    const temprano = abonoDePrueba({ fecha: '2026-03-02', montoCentimos: 3_000, creadoEn: '2026-03-02T13:00:00.000Z' });
    const d = deudaDePrueba({ abonadoCentimos: 6_000, abonos: [viejo, tarde, temprano] });
    expect(historiaDeLaDeuda(d).map((p) => p.clave)).toEqual(['inicio', `abono-${viejo.id}`, `abono-${temprano.id}`, `abono-${tarde.id}`]);
    expect(ultimoQueda(d)).toBe(d.saldoCentimos);
  });

  it('el día de un ajuste es el de Lima, no el de UTC', () => {
    const noche = ajusteDePrueba({ montoCentimos: 1_000, totalAnteriorCentimos: 50_000, totalNuevoCentimos: 51_000, creadoEn: '2026-03-05T03:00:00.000Z' });
    const d = deudaDePrueba({ totalCentimos: 51_000, totalOriginalCentimos: 50_000, ajustes: [noche] });
    expect(historiaDeLaDeuda(d)[1]).toMatchObject({ dia: '2026-03-04', titulo: 'El total subió', quedaCentimos: 51_000, detalle: 'De S/ 500.00 a S/ 510.00 · Otro' });
  });
});

describe('posible pago repetido', () => {
  const abonos = [abonoDePrueba({ codigo: 'MOV-2026-000123', fecha: '2026-03-02', montoCentimos: 10_000 }), abonoDePrueba({ fecha: '2026-03-02', montoCentimos: 7_000, estado: 'anulado' })];

  it('avisa si ya hay un abono vigente del mismo monto el mismo día; no cuenta los anulados', () => {
    const r = pagoRepetido(abonos, 10_000, '2026-03-02');
    expect(r?.codigo).toBe('MOV-2026-000123');
    expect(avisoDePagoRepetido(r!)).toBe('Ya anotaste S/ 100.00 ese día en esta deuda (MOV-2026-000123). Si es otro pago, puedes guardar.');
    expect(pagoRepetido(abonos, 7_000, '2026-03-02')).toBeNull();
    expect(pagoRepetido(abonos, 10_000, '2026-03-03')).toBeNull();
    expect(pagoRepetido(abonos, 9_999, '2026-03-02')).toBeNull();
    expect(pagoRepetido(abonos, null, '2026-03-02')).toBeNull();
    expect(pagoRepetido([], 10_000, '2026-03-02')).toBeNull();
  });
});
