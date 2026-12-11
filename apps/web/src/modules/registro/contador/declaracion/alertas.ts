import { dniEsValido, formatearSoles, igvEsperado, NOMBRES_DE_COMPROBANTE, ORIGEN_FACTURA_DE_PROVEEDOR, TASA_IGV_REDUCIDA_EN_MILESIMAS, rucEsValido, type ComprobanteDto, type MovimientoDto, type PedidoDeListaDto, type Regimen } from '@capaz/shared';
import { comprobanteDe, posiblesRepetidas, type FilaDeRegistro } from './registros.ts';

// Lo que conviene revisar antes de descargar. «Bloqueante» pide confirmar antes de bajar el archivo; «aviso» solo informa.
// Es lógica pura: no sabe de pantallas ni de Excel.

export type AlertaFiscal = { nivel: 'bloqueante' | 'aviso'; texto: string; detalle: string[] };

const MAXIMO_DE_DETALLES = 6;
/** Diferencia de IGV que se tolera por redondeo de líneas: S/ 0.10. */
export const TOLERANCIA_DE_IGV_CENTIMOS = 10;
/** Desde este total, la boleta de venta debe llevar el documento del cliente. */
const BOLETA_CON_DOCUMENTO_CENTIMOS = 70_000;
/** Diferencia entre lo facturado y el pedido que se avisa: S/ 1.00. */
const TOLERANCIA_DE_PEDIDO_CENTIMOS = 100;

const alerta = (nivel: AlertaFiscal['nivel'], texto: string, lista: readonly string[] = []): AlertaFiscal[] => [
  { nivel, texto, detalle: lista.length > MAXIMO_DE_DETALLES ? [...lista.slice(0, MAXIMO_DE_DETALLES), `y ${lista.length - MAXIMO_DE_DETALLES} más`] : [...lista] },
];
const cuando = (condicion: boolean, nivel: AlertaFiscal['nivel'], texto: string, lista: readonly string[]) => (condicion ? alerta(nivel, texto, lista) : []);
const nombre = (f: FilaDeRegistro) => `${NOMBRES_DE_COMPROBANTE[f.tipo]} ${comprobanteDe(f)}${f.contacto ? ` · ${f.contacto}` : ''}`;
const vivas = (filas: readonly FilaDeRegistro[]) => filas.filter((f) => !f.anulado);

function rucPropioFalta(fiscal: { razonSocial: string | null; ruc: string | null } | null): AlertaFiscal[] {
  if (!fiscal) return [];
  return cuando(!fiscal.ruc || !fiscal.razonSocial?.trim(), 'bloqueante', 'Falta el RUC o la razón social de tu empresa: anótalos en Ajustes › Empresa.', []);
}

function documentos(ventas: readonly FilaDeRegistro[], compras: readonly FilaDeRegistro[]): AlertaFiscal[] {
  const sinRuc = (f: FilaDeRegistro) => f.tipo === '01' && !(f.documentoTipo === 'ruc' && f.documentoNumero && rucEsValido(f.documentoNumero));
  const boletaSinDocumento = (f: FilaDeRegistro) => f.tipo === '03' && Math.abs(f.totalCentimos) >= BOLETA_CON_DOCUMENTO_CENTIMOS && !f.documentoNumero;
  const dniMalo = (f: FilaDeRegistro) => f.documentoTipo === 'dni' && !!f.documentoNumero && !dniEsValido(f.documentoNumero);
  return [
    ...cuando(vivas(ventas).some(sinRuc), 'bloqueante', 'Facturas de venta sin RUC válido del cliente (11 dígitos y dígito verificador correcto):', vivas(ventas).filter(sinRuc).map(nombre)),
    ...cuando(vivas(compras).some(sinRuc), 'bloqueante', 'Facturas de compra sin RUC válido del proveedor: sin RUC no hay crédito fiscal.', vivas(compras).filter(sinRuc).map(nombre)),
    ...cuando(vivas(ventas).some(boletaSinDocumento), 'bloqueante', 'Boletas de S/ 700 o más sin documento del cliente:', vivas(ventas).filter(boletaSinDocumento).map(nombre)),
    ...cuando([...ventas, ...compras].some(dniMalo), 'aviso', 'DNI con un largo que no es de 8 dígitos:', [...ventas, ...compras].filter(dniMalo).map(nombre)),
  ];
}

const IGV_FUERA_DE_TASA = 'El IGV no es el 18 % de la base (más de S/ 0.10 de diferencia). Revisa que no haya un error de digitación:';
const IGV_FUERA_DE_TASA_EN_COMPRAS = 'El IGV no es el 18 % ni el 10.5 % de la base (más de S/ 0.10 de diferencia). El 10.5 % es el de restaurantes y hoteles MYPE. Revisa que no haya un error de digitación:';

/** Solo donde el IGV va sobre la base: factura, boleta y sus notas. Las compras también pueden venir con la tasa reducida de 2026. */
function igvRaro(filas: readonly FilaDeRegistro[], reducida: boolean): FilaDeRegistro[] {
  const lejos = (f: FilaDeRegistro, tasa?: number) => Math.abs(Math.abs(f.igvCentimos) - igvEsperado(Math.abs(f.baseCentimos), tasa)) > TOLERANCIA_DE_IGV_CENTIMOS;
  return vivas(filas).filter((f) => f.suma && ['01', '03', '07', '08'].includes(f.tipo) && f.baseCentimos !== 0 && lejos(f) && (!reducida || lejos(f, TASA_IGV_REDUCIDA_EN_MILESIMAS)));
}

function importes(ventas: readonly FilaDeRegistro[], compras: readonly FilaDeRegistro[]): AlertaFiscal[] {
  const sinCambio = vivas([...ventas, ...compras]).filter((f) => !f.suma);
  const enVentas = igvRaro(ventas, false);
  const enCompras = igvRaro(compras, true);
  const detalle = (f: FilaDeRegistro) => `${nombre(f)} · base ${formatearSoles(f.baseCentimos)}, IGV ${formatearSoles(f.igvCentimos)}`;
  return [
    ...cuando(sinCambio.length > 0, 'bloqueante', 'Comprobantes en dólares o euros sin tipo de cambio: no entran en las sumas.', sinCambio.map(nombre)),
    ...cuando(enVentas.length > 0, 'bloqueante', IGV_FUERA_DE_TASA, enVentas.map(detalle)),
    ...cuando(enCompras.length > 0, 'bloqueante', IGV_FUERA_DE_TASA_EN_COMPRAS, enCompras.map(detalle)),
  ];
}

/** La misma factura dos veces con proveedores distintos: cuenta dos veces su IGV, que es lo caro de equivocarse. */
function repetidas(compras: readonly FilaDeRegistro[]): AlertaFiscal[] {
  const pares = posiblesRepetidas(compras);
  return cuando(pares.length > 0, 'bloqueante', 'La misma factura puede estar dos veces (en Compras y en Comprobantes, o con dos proveedores). Si es la misma, anula el comprobante repetido o corrige el proveedor:', pares.map(([a, b]) => `${nombre(a)} y ${nombre(b)}`));
}

/** Un comprobante anotado desde una factura de Compras que después se anuló allá: sigue contando acá hasta que se anule también. */
function deFacturaAnulada(compras: readonly FilaDeRegistro[], anuladas: ReadonlyMap<string, string> | null | undefined): AlertaFiscal[] {
  if (!anuladas || anuladas.size === 0) return [];
  const filas = vivas(compras).filter((f) => f.fuente === 'comprobante' && f.origenTipo === ORIGEN_FACTURA_DE_PROVEEDOR && f.origenId !== null && anuladas.has(f.origenId));
  return cuando(filas.length > 0, 'aviso', 'Comprobantes que vienen de una factura anulada en Compras: revisa si también debes anularlos aquí:', filas.map(nombre));
}

/** Con ventas sin IGV y compras con IGV, el crédito fiscal puede ir con prorrata: Capaz no la calcula. */
function prorrata(ventas: readonly FilaDeRegistro[], compras: readonly FilaDeRegistro[]): AlertaFiscal[] {
  const sinIgv = ventas.some((f) => f.suma && f.noGravadoCentimos > 0);
  const conCredito = compras.some((f) => f.suma && f.igvCentimos > 0);
  return cuando(sinIgv && conCredito, 'aviso', 'Tienes ventas sin IGV (exoneradas, inafectas o exportación) y compras con IGV: el crédito fiscal puede ir con prorrata. Capaz resta todo el IGV de compras; revísalo con tu contador.', []);
}

function sinComprobante(pedidos: readonly PedidoDeListaDto[], comprobantes: readonly ComprobanteDto[]): AlertaFiscal[] {
  const delPedido = new Map<string, ComprobanteDto[]>();
  for (const c of comprobantes) if (c.estado === 'vigente' && c.sentido === 'venta' && c.origenTipo === 'pedido' && c.origenId) delPedido.set(c.origenId, [...(delPedido.get(c.origenId) ?? []), c]);
  const faltan = pedidos.filter((p) => !delPedido.has(p.id));
  const total = faltan.reduce((s, p) => s + p.totalCentimos, 0);
  const difieren = pedidos.filter((p) => {
    const lista = delPedido.get(p.id);
    return lista && Math.abs(lista.reduce((s, c) => s + (c.tipo === '07' ? -c.totalCentimos : c.totalCentimos), 0) - p.totalCentimos) > TOLERANCIA_DE_PEDIDO_CENTIMOS;
  });
  const enOtroMes = pedidos.filter((p) => delPedido.get(p.id)?.some((c) => c.fechaEmision.slice(0, 7) !== p.fecha.slice(0, 7)));
  return [
    ...cuando(faltan.length > 0, 'aviso', `${faltan.length} ${faltan.length === 1 ? 'pedido del mes no tiene' : 'pedidos del mes no tienen'} comprobante anotado (${formatearSoles(total)} en total). Si ya los facturaste, anótalos para que entren al registro de ventas:`, faltan.map((p) => `${p.codigo} · ${p.clienteNombre} · ${formatearSoles(p.totalCentimos)}`)),
    ...cuando(difieren.length > 0, 'aviso', 'El comprobante no suma lo mismo que el pedido (diferencia de más de S/ 1.00). Puede ser un adelanto, un descuento o un error:', difieren.map((p) => `${p.codigo} · ${p.clienteNombre}`)),
    ...cuando(enOtroMes.length > 0, 'aviso', 'Comprobantes con fecha de otro mes que su pedido: cuentan en el registro del mes de su fecha, no en el de este mes. Si copiaste la fecha de hoy sin querer, anúlalo («lo anoté mal») y vuelve a anotarlo:', enOtroMes.map((p) => `${p.codigo} · ${p.clienteNombre}`)),
    ...cuando(pedidos.some((p) => p.igvCentimos === 0 && p.totalCentimos > 0), 'aviso', 'Pedidos sin IGV: confirma que de verdad son exonerados o inafectos.', pedidos.filter((p) => p.igvCentimos === 0 && p.totalCentimos > 0).map((p) => `${p.codigo} · ${p.clienteNombre}`)),
  ];
}

/** Los números de una misma serie deben seguirse: un hueco suele ser un comprobante sin anotar. */
export function huecosDeCorrelativo(filas: readonly FilaDeRegistro[]): string[] {
  const porSerie = new Map<string, number[]>();
  for (const f of filas) if (/^[0-9]+$/.test(f.numero)) porSerie.set(`${f.tipo}|${f.serie}`, [...(porSerie.get(`${f.tipo}|${f.serie}`) ?? []), Number(f.numero)]);
  const salida: string[] = [];
  for (const [clave, numeros] of porSerie) {
    const orden = [...new Set(numeros)].sort((a, b) => a - b);
    const faltan = orden.slice(1).reduce((s, n, i) => s + (n - (orden[i] as number) - 1), 0);
    if (faltan > 0) salida.push(`${clave.split('|')[1]}: faltan ${faltan} entre ${orden[0]} y ${orden[orden.length - 1]}`);
  }
  return salida;
}

function egresosSinRespaldo(movimientos: readonly MovimientoDto[], compras: readonly FilaDeRegistro[]): AlertaFiscal[] {
  const salen = movimientos.filter((m) => m.tipo === 'egreso' && m.transferenciaId === null).reduce((s, m) => s + m.montoCentimos, 0);
  const respaldado = compras.filter((f) => f.suma).reduce((s, f) => s + f.totalCentimos, 0);
  const sin = salen - respaldado;
  return cuando(sin > 0, 'aviso', `Salieron ${formatearSoles(salen)} del dinero y ${formatearSoles(Math.max(0, respaldado))} tienen comprobante de compra. Los ${formatearSoles(sin)} restantes no dan crédito fiscal: revisa si faltan facturas (sueldos y gastos sin factura son normales).`, []);
}

export type EntradaDeAlertas = {
  ventas: readonly FilaDeRegistro[];
  compras: readonly FilaDeRegistro[];
  pedidos: readonly PedidoDeListaDto[];
  comprobantes: readonly ComprobanteDto[];
  movimientos: readonly MovimientoDto[];
  regimen: Regimen;
  fiscal: { razonSocial: string | null; ruc: string | null } | null;
  /** Las facturas de Compras anuladas (id → número); sin ellas no se puede saber si un comprobante viene de una. */
  facturasAnuladas?: ReadonlyMap<string, string> | null;
};

/** Primero lo bloqueante. */
export function alertasFiscales(e: EntradaDeAlertas): AlertaFiscal[] {
  const huecos = huecosDeCorrelativo(e.ventas);
  const todas = [
    ...cuando(e.regimen === 'nrus', 'aviso', 'En el Nuevo RUS no hay registros ni IGV que declarar: el Excel muestra los totales y no calcula pago.', []),
    ...rucPropioFalta(e.fiscal),
    ...documentos(e.ventas, e.compras),
    ...importes(e.ventas, e.compras),
    ...repetidas(e.compras),
    ...deFacturaAnulada(e.compras, e.facturasAnuladas),
    ...prorrata(e.ventas, e.compras),
    ...sinComprobante(e.pedidos, e.comprobantes),
    ...cuando(huecos.length > 0, 'aviso', 'Saltos en la numeración de tus ventas (puede faltar anotar un comprobante):', huecos),
    ...egresosSinRespaldo(e.movimientos, e.compras),
  ];
  return [...todas.filter((a) => a.nivel === 'bloqueante'), ...todas.filter((a) => a.nivel === 'aviso')];
}
