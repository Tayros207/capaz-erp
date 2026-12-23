import { exito, formatearSoles, mesesEntre, NOMBRES_DE_COMPROBANTE, ORIGEN_FACTURA_DE_PROVEEDOR, periodoDeComprobante, rechazo, type ComprobanteDto, type RegistrarComprobante, type TipoDeComprobante } from '@capaz/shared';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { anularComprobante, bloquearComprobante, existeBaja, insertarComprobante, listarComprobantes, verComprobante, vigentePorOrigen, type ComprobanteConContacto } from '../repositories/comprobantes.repository.js';
import { existeContacto } from '../repositories/movimientos.repository.js';
import { leerPoliticaFiscal } from '../repositories/politica-fiscal.repository.js';
import { exigirAlcanceTotal, ID_DE_EJEMPLO, MODULO, propietarioDe } from './comun.js';
import { avisosDeEnlacesVivos } from './enlaces-de-compra.js';

// Comprobantes de venta y de compra anotados a mano para el borrador de declaración del contador.
// No se emite nada: el comprobante ya existe (portal de SUNAT, facturador, talonario). Aquí solo se anota.

const NO_EXISTE = 'No existe ese comprobante.';
const AUDITAR = (_a: unknown, d: { id: string } | null) => ({ entidadTipo: 'comprobante', entidadId: d?.id });

export const aComprobanteDto = ({ comprobante: f, contactoNombre, contactoDocumentoTipo, contactoDocumentoNumero, contactoEsNuevoRus }: ComprobanteConContacto): ComprobanteDto => ({
  id: f.id,
  sentido: f.sentido as ComprobanteDto['sentido'],
  tipo: f.tipo as ComprobanteDto['tipo'],
  serie: f.serie,
  numero: f.numero,
  fechaEmision: f.fechaEmision,
  fechaVencimiento: f.fechaVencimiento,
  periodo: periodoDeComprobante(f),
  contactoId: f.contactoId,
  contactoNombre,
  contactoDocumentoTipo,
  contactoDocumentoNumero,
  baseCentimos: f.baseCentimos,
  igvCentimos: f.igvCentimos,
  noGravadoCentimos: f.noGravadoCentimos,
  totalCentimos: f.totalCentimos,
  moneda: f.moneda as ComprobanteDto['moneda'],
  tipoCambioMilesimas: f.tipoCambioMilesimas,
  modificaTipo: f.modificaTipo,
  modificaSerie: f.modificaSerie,
  modificaNumero: f.modificaNumero,
  origenTipo: f.origenTipo,
  origenId: f.origenId,
  conRucDelComprador: f.conRucDelComprador,
  contactoEsNuevoRus,
  primeroId: f.primeroId ?? f.id,
  notas: f.notas,
  estado: f.estado as ComprobanteDto['estado'],
  motivoAnulacion: f.motivoAnulacion,
  anulacion: f.anulacion as ComprobanteDto['anulacion'],
  creadoEn: f.creadoEn.toISOString(),
});

/** Una factura de Compras se anota una sola vez: si ya hay un comprobante vigente de ella, se dice cuál. */
async function facturaYaAnotada(tx: Transaccion, ctx: ContextoDeEmpresa, args: RegistrarComprobante) {
  if (args.origenTipo !== ORIGEN_FACTURA_DE_PROVEEDOR || !args.origenId) return null;
  const previo = await vigentePorOrigen(tx, ctx, args.origenTipo, args.origenId);
  return previo ? rechazo('conflicto', `Esa factura de Compras ya está anotada como ${previo.serie}-${previo.numero}: anula ese comprobante si la quieres anotar de nuevo.`) : null;
}

/** Las comprobaciones y el alta: las usan «anotar» y «corregir». `primeroId`: el primero de la cadena, solo al corregir. */
async function anotar(args: RegistrarComprobante, ctx: ContextoDeEmpresa, tx: Transaccion, primeroId: string | null = null) {
  if (args.contactoId && !(await existeContacto(tx, ctx, args.contactoId))) return rechazo('no_encontrado', 'No existe ese cliente o proveedor.');
  const mesDeEmision = args.fechaEmision.slice(0, 7);
  const periodo = args.periodo && args.periodo !== mesDeEmision ? args.periodo : null;
  if (periodo) {
    const { mesesParaUsarCredito } = await leerPoliticaFiscal(tx, ctx);
    if (mesesEntre(mesDeEmision, periodo) > mesesParaUsarCredito) return rechazo('argumentos_invalidos', `La política de la empresa permite declarar hasta ${mesesParaUsarCredito} ${mesesParaUsarCredito === 1 ? 'mes' : 'meses'} después de la emisión: ${periodo} ya pasó ese plazo.`);
  }
  const yaAnotada = await facturaYaAnotada(tx, ctx, args);
  if (yaAnotada) return yaAnotada;
  const total = args.baseCentimos + args.igvCentimos + args.noGravadoCentimos;
  if (!Number.isSafeInteger(total)) return rechazo('argumentos_invalidos', 'Los importes son demasiado grandes.');
  const clave = { sentido: args.sentido, tipo: args.tipo, serie: args.serie, numero: args.numero, contactoId: args.contactoId ?? null };
  if (await existeBaja(tx, ctx, clave)) return rechazo('conflicto', `${NOMBRES_DE_COMPROBANTE[args.tipo as TipoDeComprobante]} ${args.serie}-${args.numero} ya está en el registro como dado de baja: no se anota de nuevo.`);
  const fila = await insertarComprobante(tx, ctx, {
    sentido: args.sentido,
    tipo: args.tipo,
    serie: args.serie,
    numero: args.numero,
    fechaEmision: args.fechaEmision,
    fechaVencimiento: args.fechaVencimiento ?? null,
    periodo,
    contactoId: args.contactoId ?? null,
    baseCentimos: args.baseCentimos,
    igvCentimos: args.igvCentimos,
    noGravadoCentimos: args.noGravadoCentimos,
    totalCentimos: total,
    moneda: args.moneda,
    tipoCambioMilesimas: args.tipoCambioMilesimas ?? null,
    modificaTipo: args.modificaTipo ?? null,
    modificaSerie: args.modificaSerie ?? null,
    modificaNumero: args.modificaNumero ?? null,
    origenTipo: args.origenTipo ?? null,
    origenId: args.origenId ?? null,
    conRucDelComprador: args.conRucDelComprador ?? null,
    primeroId,
    notas: args.notas || null,
  });
  if (!fila) return rechazo('conflicto', `Ya anotaste ${NOMBRES_DE_COMPROBANTE[args.tipo as TipoDeComprobante].toLowerCase()} ${args.serie}-${args.numero}${args.sentido === 'compra' ? (args.contactoId ? ' de ese proveedor' : ' sin proveedor') : ''} por ${formatearSoles(total)}: ${args.sentido === 'compra' && !args.contactoId ? 'si es de otro vendedor, elige el proveedor para distinguirlos' : 'anúlalo primero si lo quieres anotar de nuevo'}.`);
  const completo = await verComprobante(tx, ctx, fila.id);
  return exito(aComprobanteDto(completo ?? { comprobante: fila, contactoNombre: null, contactoDocumentoTipo: null, contactoDocumentoNumero: null, contactoEsNuevoRus: false }));
}

export const comprobanteRegistrar = definirHerramienta('comprobante_registrar', {
  modulo: MODULO,
  permiso: 'registro:editar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Anotar un comprobante de venta o de compra',
    paraQueSirve: 'Guarda el tipo, la serie, el número, la fecha y los importes de una factura, boleta o nota que ya emitiste o recibiste, para que entre al registro de ventas o de compras del mes.',
    cuandoUsarla: 'Después de facturar un pedido, o al recibir la factura de un gasto. Los importes se copian del comprobante real: Capaz no los recalcula.',
    campos: [
      { nombre: 'sentido', queSeAnota: 'venta (lo emitiste tú) o compra (te lo emitió un proveedor).', ejemplo: 'venta' },
      { nombre: 'tipo', queSeAnota: 'Código SUNAT: 01 factura, 03 boleta, 07 nota de crédito, 08 nota de débito, 12 ticket, 14 recibo de servicios, 00 otro.', ejemplo: '01' },
      { nombre: 'serie', queSeAnota: 'Serie del comprobante.', ejemplo: 'F001' },
      { nombre: 'numero', queSeAnota: 'Número del comprobante, solo dígitos.', ejemplo: '00000125' },
      { nombre: 'fechaEmision', queSeAnota: 'Fecha de emisión (AAAA-MM-DD).', ejemplo: '2026-11-18' },
      { nombre: 'periodo', queSeAnota: 'Mes en que se declara (AAAA-MM), solo si no es el de la emisión: una compra que llegó tarde. No puede ser anterior a la emisión ni pasar del plazo de la política fiscal.', ejemplo: '2026-12' },
      { nombre: 'baseCentimos', queSeAnota: 'Base gravada en céntimos, sin IGV.', ejemplo: '10000' },
      { nombre: 'igvCentimos', queSeAnota: 'IGV en céntimos, tal como sale en el comprobante.', ejemplo: '1800' },
      { nombre: 'noGravadoCentimos', queSeAnota: 'Exonerado, inafecto o no gravado, en céntimos (opcional).', ejemplo: '0' },
      { nombre: 'contactoId', queSeAnota: 'Cliente o proveedor (opcional: una boleta pequeña puede ir sin él).', ejemplo: ID_DE_EJEMPLO },
      { nombre: 'origenTipo y origenId', queSeAnota: 'De dónde sale: pedido, movimiento o mostrador, con su identificador (opcional). Una compra puede venir de una factura de proveedor del módulo Compras (factura_de_proveedor, con el código de esa factura): así cuenta una sola vez y en el mes que elijas.', ejemplo: 'pedido' },
      { nombre: 'conRucDelComprador', queSeAnota: 'Solo en compras: true si salió con el RUC de tu empresa, false si no. Una boleta sin él no sirve como gasto. No lo supongas: si no se sabe, no lo mandes.', ejemplo: 'true' },
    ],
    ejemploTecleado: 'anotar la factura F001-125 del pedido PED-2026-0042 por S/ 118.00',
    ejemploHablado: 'anota la factura efe cero cero uno ciento veinticinco de ciento dieciocho soles',
    erroresComunes: ['Ya anotaste un comprobante con ese tipo, serie y número (con o sin ceros a la izquierda).', 'Ese comprobante ya está en el registro como dado de baja.', 'Esa factura de Compras ya está anotada como comprobante.', 'Una compra con factura o nota lleva el proveedor.', 'Una nota de crédito o de débito dice a qué comprobante modifica.', 'El cliente o proveedor no existe.'],
    relacionadas: ['comprobantes_listar', 'comprobante_anular'],
  },
  auditar: AUDITAR,
  ejecutar: (args, ctx, tx) => anotar(args, ctx, tx),
});

export const comprobanteCorregir = definirHerramienta('comprobante_corregir', {
  modulo: MODULO,
  permiso: 'registro:anular',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Corregir un comprobante anotado',
    paraQueSirve: 'Cambia lo que se anotó mal: el anterior queda anulado como anotado por error y se guarda el corregido, todo en un solo paso. Si el corregido no se puede guardar, no cambia nada.',
    cuandoUsarla: 'Cuando anotaste mal la serie, el número, la fecha, el proveedor o cliente, o los importes.',
    campos: [
      { nombre: 'id', queSeAnota: 'Identificador del comprobante que se corrige.', ejemplo: ID_DE_EJEMPLO },
      { nombre: 'comprobante', queSeAnota: 'El comprobante completo como debe quedar, con los mismos campos que al anotarlo.', ejemplo: 'serie F001, número 126' },
    ],
    ejemploTecleado: 'corregir la factura F001-125: el número es 126',
    ejemploHablado: 'corrige esa factura, el total era ciento dieciocho',
    erroresComunes: ['Ese comprobante ya está anulado.', 'Ya anotaste otro comprobante con ese tipo, serie y número.', 'Una venta no se convierte en compra ni al revés.', 'Tu acceso solo alcanza a los comprobantes que anotaste tú.'],
    relacionadas: ['comprobante_registrar', 'comprobante_anular'],
  },
  auditar: AUDITAR,
  async ejecutar({ id, comprobante }, ctx, tx) {
    const fila = await bloquearComprobante(tx, ctx, id);
    if (!fila) return rechazo('no_encontrado', NO_EXISTE);
    const propietario = propietarioDe(ctx);
    if (propietario !== null && fila.creadoPor !== propietario) return rechazo('no_encontrado', NO_EXISTE);
    if (fila.estado === 'anulado') return rechazo('conflicto', 'Ese comprobante ya está anulado.');
    if (fila.sentido !== comprobante.sentido) return rechazo('argumentos_invalidos', 'Una venta no se convierte en compra ni al revés: anúlalo y anótalo donde corresponde.');
    // Se anula primero para que su número quede libre; un rechazo del alta deshace toda la transacción.
    if (!(await anularComprobante(tx, ctx, id, 'Corregido: se anotó de nuevo.', 'error'))) return rechazo('conflicto', 'El comprobante cambió mientras se corregía: vuelve a intentarlo.');
    // De dónde salió (pedido, factura de Compras) no se corrige: se conserva.
    const origen = fila.origenTipo && fila.origenId ? { origenTipo: fila.origenTipo as RegistrarComprobante['origenTipo'], origenId: fila.origenId } : {};
    return anotar({ ...comprobante, ...origen }, ctx, tx, fila.primeroId ?? fila.id);
  },
});

export const comprobanteAnular = definirHerramienta('comprobante_anular', {
  modulo: MODULO,
  permiso: 'registro:anular',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Anular un comprobante anotado',
    paraQueSirve: 'Saca un comprobante del registro de ventas o de compras: queda guardado como anulado, con su motivo. No borra nada.',
    cuandoUsarla: 'Cuando anotaste mal la serie, el número o los importes: anula y anota el correcto. También si el comprobante se dio de baja.',
    campos: [
      { nombre: 'id', queSeAnota: 'Identificador del comprobante.', ejemplo: ID_DE_EJEMPLO },
      { nombre: 'motivo', queSeAnota: 'Por qué se anula.', ejemplo: 'Número mal digitado' },
      { nombre: 'clase', queSeAnota: 'error (lo anotaste mal: sale del registro) o baja (el comprobante existe pero se dio de baja: queda en cero). Por defecto error.', ejemplo: 'error' },
    ],
    ejemploTecleado: 'anular el comprobante F001-125 porque el número estaba mal',
    ejemploHablado: 'anula esa factura, me equivoqué en el número',
    erroresComunes: ['Ese comprobante ya está anulado.', 'Tu acceso solo alcanza a los comprobantes que anotaste tú.'],
    relacionadas: ['comprobante_registrar', 'comprobantes_listar'],
  },
  auditar: AUDITAR,
  async ejecutar(args, ctx, tx) {
    const fila = await bloquearComprobante(tx, ctx, args.id);
    if (!fila) return rechazo('no_encontrado', NO_EXISTE);
    const propietario = propietarioDe(ctx);
    if (propietario !== null && fila.creadoPor !== propietario) return rechazo('no_encontrado', NO_EXISTE);
    if (fila.estado === 'anulado') return rechazo('conflicto', 'Ese comprobante ya está anulado.');
    if (!(await anularComprobante(tx, ctx, args.id, args.motivo, args.clase))) return rechazo('conflicto', 'El comprobante cambió mientras se anulaba: vuelve a intentarlo.');
    const completo = await verComprobante(tx, ctx, args.id);
    return completo ? exito(aComprobanteDto(completo), { avisos: await avisosDeEnlacesVivos(tx, ctx, fila) }) : rechazo('no_encontrado', NO_EXISTE);
  },
});

export const comprobantesListar = definirHerramienta('comprobantes_listar', {
  modulo: MODULO,
  permiso: 'registro:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Listar comprobantes anotados',
    paraQueSirve: 'Muestra los comprobantes de venta y de compra anotados, por fecha de emisión, con el cliente o proveedor y sus importes. Hasta 2,000 por consulta.',
    cuandoUsarla: 'Para armar el registro de ventas y de compras del mes, o para ver si un pedido ya tiene su comprobante.',
    campos: [
      { nombre: 'desde y hasta', queSeAnota: 'Rango de fechas de emisión (AAAA-MM-DD), opcional.', ejemplo: '2026-11-01' },
      { nombre: 'sentido', queSeAnota: 'venta o compra (opcional: los dos).', ejemplo: 'venta' },
      { nombre: 'origenTipo y origenId', queSeAnota: 'Solo los de un pedido o movimiento (opcional).', ejemplo: 'pedido' },
      { nombre: 'incluirAnulados', queSeAnota: 'true para ver también los anulados.', ejemplo: 'false' },
    ],
    ejemploTecleado: 'ver los comprobantes de venta de noviembre',
    ejemploHablado: 'qué facturas emití en noviembre',
    erroresComunes: ['Tu acceso es solo a tus propios registros: esta lista suma lo de toda la empresa.'],
    relacionadas: ['comprobante_registrar', 'comprobante_anular'],
  },
  async ejecutar(args, ctx, tx) {
    const sinAlcance = exigirAlcanceTotal(ctx);
    if (sinAlcance) return sinAlcance;
    const { items, total } = await listarComprobantes(tx, ctx, args);
    return exito({ items: items.map(aComprobanteDto), total });
  },
});
