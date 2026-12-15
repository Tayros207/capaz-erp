// El dinero al final de la cascada: cuentas, deudas (de pedidos, compras y taller), abonos, constancias,
// movimientos anulados y corregidos, y comprobantes.
import { rucFicticio } from '../azar.ts';
import { caso, centimos, en, hace, hoy, intentar, listar, repetir, resolverBandeja, tramo, type Ctx } from './base.ts';

const MEDIOS = ['efectivo', 'efectivo', 'transferencia', 'yape', 'plin', 'tarjeta'] as const;
const INGRESOS = ['Venta de cemento al contado', 'Venta de fierro', 'Venta de mostrador', 'Venta de pinturas', 'Cobro de flete', 'Alquiler de equipo'];
const EGRESOS = ['Flete de mercadería', 'Alquiler del local', 'Pago de luz', 'Pago de agua', 'Planilla semanal', 'Mantenimiento del camión', 'Útiles de oficina'];

async function cuentas(c: Ctx): Promise<any[]> {
  await intentar(c, () => c.s.herramienta('registro_iniciar'));
  const hay = await listar(c, 'cuentas_listar');
  const nuevas = [
    { nombre: 'Banco BCP · cuenta corriente', tipo: 'banco', saldoInicialCentimos: centimos(48_000) },
    { nombre: 'Yape de la tienda', tipo: 'billetera', saldoInicialCentimos: centimos(350) },
  ];
  for (const n of nuevas) if (!hay.some((x: any) => x.nombre === n.nombre)) await intentar(c, () => c.s.herramienta('cuenta_crear', n));
  return listar(c, 'cuentas_listar');
}

async function unMovimiento(c: Ctx, ctas: any[], categorias: any[], i: number): Promise<void> {
  const tipo = i % 5 < 3 ? 'ingreso' : 'egreso';
  const cat = categorias.filter((x) => x.tipo === tipo);
  const m = await c.s.herramienta('movimiento_registrar', {
    tipo,
    montoCentimos: centimos(c.az.int(8, tipo === 'ingreso' ? 2500 : 900)),
    fecha: hace(i % 10 === 0 ? 0 : c.az.int(1, 150)),
    cuentaId: c.az.pick(ctas).id,
    categoriaId: i % 9 === 0 ? null : (cat.length ? c.az.pick(cat).id : null),
    contactoId: i % 2 ? c.az.pick(tipo === 'ingreso' ? c.clientes : c.proveedores).id : null,
    medioDePago: c.az.pick(MEDIOS),
    descripcion: i % 14 === 0 ? null : c.az.pick(tipo === 'ingreso' ? INGRESOS : EGRESOS),
  });
  if (i % 20 === 7) await c.s.herramienta('movimiento_anular', { id: m.id, motivo: 'Se registró dos veces' }), caso(c, 'Movimiento anulado', m.codigo);
  else if (i % 20 === 13) await c.s.herramienta('movimiento_corregir', { id: m.id, motivo: 'Monto mal digitado', montoCentimos: m.montoCentimos + 1500 }), caso(c, 'Movimiento corregido', m.codigo);
  else caso(c, i % 9 === 0 ? 'Movimiento sin categoría' : `Movimiento de ${tipo}`, m.codigo);
}

async function movimientos(c: Ctx, ctas: any[]): Promise<void> {
  const categorias = (await listar(c, 'categorias_listar')).filter((x: any) => x.nombre !== 'Transferencia');
  const hay = await listar(c, 'movimientos_listar', { estado: 'todos' });
  const manuales = hay.filter((m: any) => !m.deudaId).length;
  await repetir(c, 'movimientos de caja', manuales, 150, (i) => unMovimiento(c, ctas, categorias, i));
  if (hay.some((m: any) => m.transferenciaId)) return;
  const origen = ctas.find((x) => x.esPrincipal) ?? ctas[0];
  const destino = ctas.find((x) => x.tipo === 'banco' && x.id !== origen.id);
  for (let i = 0; destino && i < 8; i++) {
    await intentar(c, () => c.s.herramienta('cuentas_transferir', { origenId: origen.id, destinoId: destino.id, montoCentimos: centimos(c.az.int(200, 2000)), fecha: hace(c.az.int(1, 120)), nota: 'Depósito de la caja al banco' }));
    caso(c, 'Transferencia entre cuentas', 'caja → banco');
  }
}

const CUPOS_DEUDA = [['sin_pago', 3], ['vence_hoy', 1], ['por_vencer', 2], ['vencida', 3], ['parcial', 4], ['pagada', 4], ['anulada', 1], ['sin_fecha', 1], ['fija', 1]] as const;

async function deudaSuelta(c: Ctx, i: number): Promise<void> {
  const tipo = tramo(i, CUPOS_DEUDA);
  const cobrar = i % 2 === 0;
  const dias = c.az.int(15, 110);
  const vence = tipo === 'vence_hoy' ? hoy() : tipo === 'sin_pago' ? en(c.az.int(10, 30)) : tipo === 'por_vencer' || tipo === 'fija' ? en(c.az.int(1, 7)) : tipo === 'sin_fecha' ? null : hace(tipo === 'vencida' ? c.az.int(2, dias - 1) : dias - 10);
  const d = await c.s.herramienta('deuda_crear', {
    tipo: cobrar ? 'por_cobrar' : 'por_pagar',
    contactoId: c.az.pick(cobrar ? c.clientes : c.proveedores).id,
    concepto: cobrar ? `Material al crédito · obra ${i + 1}` : tipo === 'fija' ? 'Alquiler del local' : `Factura de mercadería ${i + 1}`,
    totalCentimos: centimos(c.az.int(60, 6000)),
    fecha: hace(dias),
    venceEn: vence,
    fijo: tipo === 'fija',
  });
  const parte = Math.round(d.totalCentimos / 30) * 10;
  if (tipo === 'parcial') await c.s.herramienta('deuda_abonar', { id: d.id, montoCentimos: parte, fecha: hace(c.az.int(0, 9)) });
  if (tipo === 'pagada') await c.s.herramienta('deuda_abonar', { id: d.id, montoCentimos: d.totalCentimos, medioDePago: 'transferencia' });
  if (tipo === 'anulada') await c.s.herramienta('deuda_anular', { id: d.id, motivo: 'La venta no se concretó' });
  caso(c, `Deuda ${cobrar ? 'por cobrar' : 'por pagar'} ${tipo.replace('_', ' ')}`, d.codigo);
}

/** Abonos sobre las deudas que llegaron de la cascada en esta corrida: ninguno, uno, varios o hasta cancelar. */
async function abonar(c: Ctx, tipo: 'por_cobrar' | 'por_pagar', previas: Set<string>): Promise<void> {
  const abiertas = (await listar(c, 'deudas_listar', { tipo })).filter((d: any) => d.origenTipo !== null && !previas.has(d.id));
  for (const [i, d] of abiertas.entries()) {
    const pagos = [0, 1, 2, -1, -2][i % 5]!; // negativos: se paga todo (en 1 o 2 partes)
    if (pagos === 0 || d.saldoCentimos <= 0) continue;
    const parte = Math.max(100, Math.round(d.saldoCentimos / 30) * 10);
    const montos = pagos === -1 ? [d.saldoCentimos] : pagos === -2 ? [parte, d.saldoCentimos - parte] : Array<number>(pagos).fill(parte);
    for (const montoCentimos of montos.filter((m) => m > 0)) {
      await intentar(c, () => c.s.herramienta('deuda_abonar', { id: d.id, montoCentimos, medioDePago: c.az.pick(MEDIOS), fecha: hace(c.az.int(0, 9)) }));
    }
    caso(c, pagos < 0 ? `Deuda ${tipo.replace('_', ' ')} cancelada del todo` : `Deuda ${tipo.replace('_', ' ')} con abonos parciales`, d.codigo);
  }
}

async function ajustesYCorrecciones(c: Ctx, previas: Set<string>): Promise<void> {
  const abiertas = (await listar(c, 'deudas_listar', { tipo: 'por_cobrar' })).filter((d: any) => !previas.has(d.id));
  for (const d of abiertas.filter((x: any) => x.origenTipo === null).slice(0, 3)) {
    await intentar(c, () => c.s.herramienta('deuda_ajustar', { id: d.id, nuevoTotalCentimos: d.totalCentimos + 2_500, motivoCodigo: 'precio_acordado', motivoTexto: 'Se agregó el flete' }));
    caso(c, 'Deuda con ajuste de total', d.codigo);
  }
  for (const d of abiertas.filter((x: any) => x.abonadoCentimos > 0).slice(0, 2)) {
    await intentar(c, () => c.s.herramienta('deuda_anular_con_pagos', { id: d.id, motivo: 'Venta devuelta completa' }));
    caso(c, 'Deuda anulada junto con sus pagos', d.codigo);
  }
}

/** Constancias de cancelación: vigentes y, en dos, anuladas solas al anular un pago. */
async function constancias(c: Ctx, previas: Set<string>): Promise<void> {
  const pagadas = (await listar(c, 'deudas_listar', { tipo: 'por_cobrar', estado: 'pagadas' })).filter((d: any) => !previas.has(d.id));
  for (const [i, d] of pagadas.slice(0, 12).entries()) {
    const r = await intentar(c, () => c.s.herramienta('constancia_emitir', { deudaId: d.id }));
    if (!r || r.yaExistia) continue;
    if (i % 6 !== 5) {
      caso(c, 'Constancia de cancelación vigente', r.constancia.codigo);
      continue;
    }
    const ver = await intentar(c, () => c.s.herramienta('deuda_ver', { id: d.id }));
    const pago = ver?.abonos?.find((a: any) => a.estado !== 'anulado');
    if (pago) await intentar(c, () => c.s.herramienta('movimiento_anular', { id: pago.id, motivo: 'El depósito fue rechazado' })), caso(c, 'Constancia anulada porque se anuló un pago', r.constancia.codigo);
  }
}

async function unComprobante(c: Ctx, empresas: any[], i: number): Promise<void> {
  const tipo = tramo(i, [['factura', 5], ['boleta', 6], ['nota', 1], ['compra', 3], ['dolares', 1], ['anulado', 1]] as const);
  const base = c.az.int(20, 3500) * 100;
  const igv = Math.round(base * 0.18);
  const compra = tipo === 'compra';
  const factura = tipo === 'factura' || tipo === 'dolares' || tipo === 'nota';
  const contacto = compra ? c.az.pick(c.proveedores) : factura ? c.az.pick(empresas) : i % 2 ? c.az.pick(c.clientes) : null;
  const r = await c.s.herramienta('comprobante_registrar', {
    sentido: compra ? 'compra' : 'venta',
    tipo: tipo === 'nota' ? '07' : factura || compra ? '01' : '03',
    serie: tipo === 'nota' ? 'FC01' : compra ? `F${100 + (i % 7)}` : factura ? 'F001' : 'B001',
    numero: String(1000 + i),
    fechaEmision: hace(c.az.int(0, 70)),
    ...(contacto ? { contactoId: contacto.id } : {}),
    baseCentimos: base,
    igvCentimos: igv,
    ...(tipo === 'dolares' ? { moneda: 'USD', tipoCambioMilesimas: 3750 } : {}),
    ...(tipo === 'nota' ? { modificaTipo: '01', modificaSerie: 'F001', modificaNumero: '1000' } : {}),
  });
  if (tipo === 'anulado') await c.s.herramienta('comprobante_anular', { id: r.id ?? r.comprobante?.id, motivo: 'Datos del cliente equivocados', clase: 'error' });
  caso(c, `Comprobante: ${tipo}`, `${r.serie ?? ''}-${r.numero ?? ''}`);
}

async function comprobantes(c: Ctx): Promise<void> {
  const empresas = c.clientes.filter((x) => x.documentoTipo === 'ruc');
  if (empresas.length === 0) empresas.push({ id: (await c.s.herramienta('clientes_crear', { tipo: 'cliente', clase: 'empresa', nombre: 'Constructora Factura S.A.C.', documentoTipo: 'ruc', documentoNumero: rucFicticio(c.az) })).id });
  const hay = (await intentar(c, () => c.s.herramienta('comprobantes_listar', { incluirAnulados: true })))?.total ?? 0;
  await repetir(c, 'comprobantes', hay, 100, (i) => unComprobante(c, empresas, i));
}

/** Todas las deudas de la empresa, de los dos lados y en cualquier estado. */
const todasLasDeudas = async (c: Ctx): Promise<any[]> => [
  ...(await listar(c, 'deudas_listar', { tipo: 'por_cobrar', estado: 'todas' })),
  ...(await listar(c, 'deudas_listar', { tipo: 'por_pagar', estado: 'todas' })),
];

export async function sembrarDinero(c: Ctx): Promise<void> {
  if (!c.modulos.has('registro') || c.clientes.length === 0) return;
  const ctas = await cuentas(c);
  if (ctas.length === 0) return;
  const previas = new Set<string>((await todasLasDeudas(c)).map((d) => d.id));
  // Cascada: pedidos confirmados, compras recibidas y órdenes de taller proponen sus deudas en la bandeja.
  await resolverBandeja(c, 'deuda_crear', { pendientes: 8, descartados: 4 });
  await resolverBandeja(c, 'deuda_crear_con_adelanto', { pendientes: 3, descartados: 1 });
  await resolverBandeja(c, 'deuda_abonar', { pendientes: 5, descartados: 2 });
  await movimientos(c, ctas);
  const sueltas = (await todasLasDeudas(c)).filter((d) => d.origenTipo === null).length;
  await repetir(c, 'deudas anotadas a mano', sueltas, 60, (i) => deudaSuelta(c, i));
  await abonar(c, 'por_cobrar', previas);
  await abonar(c, 'por_pagar', previas);
  await ajustesYCorrecciones(c, previas);
  await constancias(c, previas);
  await comprobantes(c);
}
