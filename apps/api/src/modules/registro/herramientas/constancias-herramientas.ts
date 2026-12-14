import { exito, formatearSoles, rechazo, type AjusteDeConstanciaDto, type ConstanciaDto, type MotivoDeCorreccion } from '@capaz/shared';
import { siguienteNumero } from '../../../core/correlativos/siguiente-numero.js';
import { hoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { cuadraConElTrabajo, cuentasDeTrabajos } from '../../../core/trabajos/cuenta-del-trabajo.js';
import type { RegistroDeTrabajos } from '../../../core/trabajos/registro-de-trabajos.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';
import { CLAVE_DE_CONSTANCIA, puedeCertificarse } from '../domain/constancia.js';
import type { TipoDeDeuda } from '../domain/codigos.js';
import type { EstadoDeDeuda } from '../domain/deuda.js';
import { ajustesDeDeuda } from '../repositories/ajustes.repository.js';
import { anularVigente, constanciasDeDeuda, documentoDelCliente, insertarConstancia, type DatosDeConstancia } from '../repositories/constancias.repository.js';
import { bloquearDeuda, verDeuda, type DeudaConContacto } from '../repositories/deudas.repository.js';
import { abonosDeDeuda } from '../repositories/movimientos.repository.js';
import { ID_DE_EJEMPLO, MODULO, propietarioDe, rechazoDe } from './comun.js';
import { aMovimientoDto } from './mapeo.js';

// Constancia de cancelación de una cuenta por cobrar: numerada, con la foto del trabajo y de sus pagos. No mueve dinero.

/** Lo que lee el cliente sobre un cambio del total. La nota libre del ajuste es interna y no sale en el documento. */
const CAMBIO_PARA_EL_CLIENTE: Record<MotivoDeCorreccion, string> = {
  igv: 'IGV',
  precio_acordado: 'Precio acordado',
  cantidad: 'Cambio de cantidad',
  lineas: 'Cambio en el detalle del trabajo',
  error_digitacion: 'Corrección del importe',
  otro: 'Otro cambio acordado',
};

/** Lo que se hizo, si la cuenta nació de un pedido u orden del mismo cliente: nunca se imprime el trabajo de otro. */
async function trabajoDeLaDeuda(trabajos: RegistroDeTrabajos, tx: Transaccion, ctx: ContextoDeEmpresa, d: DeudaConContacto) {
  if (!d.origenTipo || !d.origenId) return null;
  const t = await trabajos.leer(tx, ctx, d.origenTipo, d.origenId);
  return t && t.clienteId === d.contactoId ? t.detalle : null;
}

/** De dónde viene la cuenta, como se nombra en un mensaje. */
const TRABAJO: Record<string, string> = { pedido: 'El pedido', produccion: 'La orden' };

/**
 * Por qué no se puede decir que ese trabajo está cancelado: su pedido u orden vale otra cosa que la cuenta (se corrigió y la
 * cuenta todavía no). `null` si cuadran o si la cuenta no nació de un trabajo que se pueda leer.
 */
async function descuadreConElTrabajo(trabajos: RegistroDeTrabajos, tx: Transaccion, ctx: ContextoDeEmpresa, d: DeudaConContacto): Promise<string | null> {
  const trabajo = await trabajoDeLaDeuda(trabajos, tx, ctx, d);
  if (!trabajo || !d.origenTipo || !d.origenId) return null;
  const cuenta = (await cuentasDeTrabajos(tx, ctx, d.origenTipo, [d.origenId])).get(d.origenId);
  if (!cuenta || cuadraConElTrabajo(cuenta, trabajo.totalCentimos)) return null;
  const nombre = TRABAJO[d.origenTipo] ?? 'El trabajo';
  return `${nombre} dice ${formatearSoles(trabajo.totalCentimos)} y su cuenta en Finanzas ${formatearSoles(cuenta.totalCentimos - cuenta.aFavorCentimos)}: no se puede certificar que está cancelado hasta que cuadren. Aprueba el ajuste en la Bandeja o ajusta la cuenta.`;
}

/** La foto de la deuda al certificarla: cliente, pagos vigentes y cambios del total. */
async function fotoDeLaDeuda(tx: Transaccion, ctx: ContextoDeEmpresa, d: DeudaConContacto): Promise<Omit<DatosDeConstancia, 'numero' | 'anio' | 'trabajo'>> {
  const abonos = (await abonosDeDeuda(tx, ctx, d.id)).filter((a) => a.estado === 'activo').map(aMovimientoDto);
  const ajustes = await ajustesDeDeuda(tx, ctx, d.id);
  return {
    deudaId: d.id,
    clienteNombre: d.contactoNombre,
    clienteDocumento: await documentoDelCliente(tx, ctx, d.contactoId),
    concepto: d.concepto,
    totalOriginalCentimos: d.totalCentimos - ajustes.reduce((s, a) => s + a.montoCentimos, 0),
    totalCentimos: d.totalCentimos,
    aFavorCentimos: ajustes[0]?.aFavorCentimos ?? 0,
    pagos: abonos.map((a) => ({ codigo: a.codigo, fecha: a.fecha, medio: a.medioDePago, montoCentimos: a.montoCentimos })),
    // Del más antiguo al más nuevo, como se leen en el documento.
    ajustes: [...ajustes].reverse().map((a): AjusteDeConstanciaDto => ({ fecha: a.creadoEn, montoCentimos: a.montoCentimos, motivo: CAMBIO_PARA_EL_CLIENTE[a.motivoCodigo] })),
  };
}

/** Anota la constancia con su número y la devuelve como se lee. */
async function emitirNueva(trabajos: RegistroDeTrabajos, tx: Transaccion, ctx: ContextoDeEmpresa, d: DeudaConContacto): Promise<ConstanciaDto> {
  const { anio } = await hoyDeLaEmpresa(tx);
  const foto = await fotoDeLaDeuda(tx, ctx, d);
  const trabajo = await trabajoDeLaDeuda(trabajos, tx, ctx, d);
  const numero = await siguienteNumero(tx, CLAVE_DE_CONSTANCIA, { anio });
  await insertarConstancia(tx, ctx, { ...foto, trabajo, numero, anio });
  const [nueva] = await constanciasDeDeuda(tx, ctx, d.id);
  if (!nueva || nueva.estado !== 'vigente') throw new Error('La constancia recién emitida no se pudo leer.');
  return nueva;
}

const AYUDA_DE_EMITIR = {
  titulo: 'Emitir la constancia de cancelación',
  paraQueSirve: 'Certifica que un trabajo o una deuda por cobrar quedó pagada del todo, con número propio, el detalle del trabajo y cada pago. Si después se anula un pago o cambia el total, la constancia se anula sola.',
  cuandoUsarla: 'Cuando el cliente terminó de pagar y pide un documento que diga que ya no debe nada de ese trabajo. Si ya hay una vigente, devuelve la misma, salvo que pidas volver a emitirla.',
  campos: [
    { nombre: 'deudaId', queSeAnota: 'Identificador de la cuenta por cobrar.', ejemplo: ID_DE_EJEMPLO },
    { nombre: 'reemitir', queSeAnota: 'Verdadero para anular la vigente y sacar otra con número nuevo, por ejemplo tras corregir el documento del cliente (opcional).', ejemplo: 'false' },
  ],
  ejemploTecleado: 'emitir la constancia de cancelación de la deuda CXC-2026-0007',
  ejemploHablado: 'hazle a José Pérez su constancia de que ya canceló todo',
  erroresComunes: ['Todavía falta cobrar una parte.', 'El pedido u orden vale otra cosa que la cuenta: falta ajustarla.', 'Es una cuenta por pagar.', 'La deuda está anulada.'],
  relacionadas: ['constancias_listar', 'deuda_ver', 'deuda_abonar'],
};

/** Necesita saber leer los trabajos, así que se arma al arrancar el módulo. */
export const crearConstanciaEmitir = (trabajos: RegistroDeTrabajos) =>
  definirHerramienta('constancia_emitir', {
    modulo: MODULO,
    permiso: 'registro:editar',
    criticidad: 'normal',
    ayuda: AYUDA_DE_EMITIR,
    auditar: (a, d) => ({ entidadTipo: 'deuda', entidadId: a.deudaId, resumen: d ? { constancia: d.constancia.codigo, totalCentimos: d.constancia.totalCentimos, yaExistia: d.yaExistia, ...(a.reemitir && { reemitir: true }) } : undefined }),
    async ejecutar(args, ctx, tx) {
      // Con la deuda bloqueada nadie anula un pago ni ajusta el total mientras se saca la foto.
      if (!(await bloquearDeuda(tx, ctx, args.deudaId, propietarioDe(ctx)))) return rechazo('no_encontrado', 'No existe esa deuda.');
      const d = await verDeuda(tx, ctx, args.deudaId, null);
      if (!d) throw new Error('La deuda bloqueada no se pudo leer.');
      const previa = (await constanciasDeDeuda(tx, ctx, d.id)).find((x) => x.estado === 'vigente');
      const descuadre = await descuadreConElTrabajo(trabajos, tx, ctx, d);
      if (previa && !args.reemitir && !descuadre) return exito({ constancia: previa, yaExistia: true });
      const regla = puedeCertificarse({ tipo: d.tipo as TipoDeDeuda, estado: d.estado as EstadoDeDeuda, totalCentimos: d.totalCentimos, abonadoCentimos: d.abonadoCentimos });
      if (!regla.ok) return rechazoDe(regla);
      if (descuadre) return rechazo('conflicto', descuadre);
      if (previa) await anularVigente(tx, ctx, d.id, 'Se volvió a emitir con otro número');
      return exito({ constancia: await emitirNueva(trabajos, tx, ctx, d), yaExistia: false });
    },
  });

export const crearConstanciasListar = (trabajos: RegistroDeTrabajos) =>
  definirHerramienta('constancias_listar', {
    modulo: MODULO,
    permiso: 'registro:ver',
    criticidad: 'lectura',
    ayuda: {
      titulo: 'Ver las constancias de una deuda',
      paraQueSirve: 'Muestra la constancia de cancelación vigente de una deuda y las que se anularon, con su motivo.',
      cuandoUsarla: 'Para reimprimir la constancia de un trabajo o saber por qué una dejó de valer.',
      campos: [{ nombre: 'deudaId', queSeAnota: 'Identificador de la deuda.', ejemplo: ID_DE_EJEMPLO }],
      ejemploTecleado: 'ver la constancia de la deuda CXC-2026-0007',
      ejemploHablado: 'muéstrame la constancia de cancelación de José Pérez',
      erroresComunes: ['La deuda no existe, es de otra empresa o no la creaste tú.'],
      relacionadas: ['constancia_emitir', 'deuda_ver'],
    },
    async ejecutar(args, ctx, tx) {
      const d = await verDeuda(tx, ctx, args.deudaId, propietarioDe(ctx));
      if (!d) return rechazo('no_encontrado', 'No existe esa deuda.');
      const items = await constanciasDeDeuda(tx, ctx, d.id);
      const hayVigente = items.some((x) => x.estado === 'vigente');
      return exito({ items, descuadre: hayVigente ? await descuadreConElTrabajo(trabajos, tx, ctx, d) : null });
    },
  });
