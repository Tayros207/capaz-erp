import { exito, NOMBRES_DE_BANCO, rechazo, type BancoDePago, type ErrorDeRespuesta, type FilaDeExportacion } from '@capaz/shared';
import { CifradoInvalido, type Cifrador } from '../../../core/conectores/cifrado.js';
import { hashCanonico } from '../../../core/herramientas/confirmacion.js';
import { definirHerramienta, type ContextoDeHerramienta, type HerramientaRegistrada } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { codigoDeLote, codigoDePago } from '../domain/codigos.js';
import { armarCsv, nombreDeArchivoDeLote, ordenarPorBanco, totalesPorBanco } from '../domain/pagos-csv.js';
import { evaluarExportacion, type EstadoDeLote } from '../domain/pagos-lotes.js';
import { formatearMonto } from '../domain/pagos-limites.js';
import { numerosCifradosDe } from '../repositories/cuentas-de-proveedor.repository.js';
import { bloquearLote, cambiarLote, verLote } from '../repositories/lotes-de-pago.repository.js';
import { anotarEvento, contarEventosDeLote } from '../repositories/pagos-eventos.repository.js';
import { pagosDelLote, type PagoCompleto } from '../repositories/pagos.repository.js';
import { MODULO, propietarioDe } from './comun.js';
import { comoPagosParaArmar, ID_DE_LOTE_DE_EJEMPLO, loteComoDto, noExisteLote } from './lotes-comun.js';
import { sqlAhora } from './pagos-comun.js';

// Exportar un lote para el banco (§5.5, D14): el CSV ordenado por banco y los datos de la vista imprimible. Es el único lugar, con
// `cuenta_proveedor_ver_numero`, donde sale un número de cuenta completo: se descifran solo los números de las cuentas de ESTE lote,
// por la pantalla, con confirmación, y cada exportación deja su hecho. Exportar de nuevo está permitido y deja otro hecho.

const aadDeCuenta = (empresaId: string, cuentaId: string): string => `cuenta_de_proveedor:${empresaId}:${cuentaId}`;
const sinClave = () => rechazo('sin_conexion', 'El servidor no tiene configurada la clave de cifrado: no se pueden leer los números de cuenta.');
type Rechazo = { ok: false; error: ErrorDeRespuesta };

/** Los pagos del lote con su cuenta vuelta a comprobar; devuelve el motivo si el lote no puede exportarse ahora. */
async function revisarLoteParaExportar(tx: Transaccion, ctx: ContextoDeHerramienta, id: string): Promise<{ ok: true; estado: EstadoDeLote; pagos: PagoCompleto[] } | Rechazo> {
  const lote = await verLote(tx, ctx, id, propietarioDe(ctx));
  if (!lote) return noExisteLote();
  const pagos = await pagosDelLote(tx, ctx, id, null);
  const regla = evaluarExportacion(lote.estado as EstadoDeLote, await comoPagosParaArmar(tx, ctx, pagos));
  return regla.ok ? { ok: true, estado: lote.estado as EstadoDeLote, pagos } : rechazo(regla.codigo, regla.mensaje);
}

/** Descifra los números de las cuentas de estos pagos y arma las filas del archivo. */
async function filasDeExportacion(tx: Transaccion, ctx: ContextoDeHerramienta, cifrador: Cifrador, pagos: readonly PagoCompleto[]): Promise<{ ok: true; filas: FilaDeExportacion[] } | Rechazo> {
  const cuentas = new Map((await numerosCifradosDe(tx, ctx, [...new Set(pagos.map((p) => p.cuentaDestinoId).filter((x): x is string => x !== null))])).map((c) => [c.id, c]));
  const filas: FilaDeExportacion[] = [];
  for (const p of pagos) {
    const c = p.cuentaDestinoId ? cuentas.get(p.cuentaDestinoId) : undefined;
    if (!c) return rechazo('conflicto', `${codigoDePago(p.anio, p.numero)} no tiene cuenta de destino.`);
    let numero: string;
    try {
      numero = cifrador.descifrar(c.numeroCifrado, aadDeCuenta(ctx.empresaId, c.id));
    } catch (e) {
      if (e instanceof CifradoInvalido) return rechazo('conflicto', `No se pudo leer el número de la cuenta de «${p.proveedorNombre}»: la clave de cifrado cambió. Anota la cuenta de nuevo.`);
      throw e;
    }
    const banco = c.banco as BancoDePago;
    filas.push({
      pagoId: p.id,
      codigoDePago: codigoDePago(p.anio, p.numero),
      proveedor: p.proveedorNombre,
      banco,
      nombreDeBanco: NOMBRES_DE_BANCO[banco],
      tipoNumero: c.tipoNumero as FilaDeExportacion['tipoNumero'],
      numero,
      titular: c.titular,
      montoCentimos: p.montoCentimos,
      moneda: c.moneda as FilaDeExportacion['moneda'],
      concepto: p.concepto,
    });
  }
  return { ok: true, filas };
}

export function crearLoteExportar(cifrador: Cifrador | null): HerramientaRegistrada {
  return definirHerramienta('lote_exportar', {
    modulo: MODULO,
    permiso: 'registro:pagos_ejecutar',
    criticidad: 'critica',
    ayuda: {
      titulo: 'Exportar un lote para el banco',
      paraQueSirve: 'Entrega el archivo CSV del lote (ordenado por banco: proveedor, banco, tipo de número, número de cuenta, CCI o celular completo, titular, monto, moneda, concepto y código del pago) y los datos de la vista imprimible. Es el único momento en que salen los números completos: cada exportación queda registrada con quién y cuándo. Se puede exportar de nuevo y deja otro registro.',
      cuandoUsarla: 'Cuando el lote está armado y quien paga va a cargar o copiar la lista en el banco. Solo desde la pantalla.',
      campos: [{ nombre: 'id', queSeAnota: 'Identificador del lote.', ejemplo: ID_DE_LOTE_DE_EJEMPLO }],
      ejemploTecleado: 'exportar el lote LOT-2026-0001 para el banco',
      ejemploHablado: 'baja el archivo del lote de hoy',
      erroresComunes: ['Solo se exporta un lote armado o exportado.', 'La cuenta de un proveedor ya no está verificada: saca ese pago del lote.', 'El servidor no tiene la clave de cifrado configurada o cambió.', 'Las acciones críticas se confirman desde la pantalla.'],
      relacionadas: ['lote_armar', 'lote_ver', 'pago_marcar_pagado', 'cuenta_proveedor_ver_numero'],
    },
    auditar: (a, d) => ({ entidadTipo: 'lote', entidadId: a.id, resumen: d ? { codigo: d.lote.codigo, pagos: d.imprimible.filas.length, totalCentimos: d.imprimible.totalCentimos, veces: d.imprimible.vecesExportado } : undefined }),
    async resumir(a, ctx, tx) {
      const r = await revisarLoteParaExportar(tx, ctx, a.id);
      if (!r.ok) return r;
      const lote = (await verLote(tx, ctx, a.id, propietarioDe(ctx)))!;
      const codigo = codigoDeLote(lote.anio, lote.numero);
      const veces = await contarEventosDeLote(tx, ctx, a.id, 'exportado');
      const aviso = veces > 0 ? ` Este lote ya se exportó ${veces === 1 ? 'una vez' : `${veces} veces`}.` : '';
      return {
        ok: true,
        resumen: {
          resumen: `Exportarás el lote ${codigo}: ${r.pagos.length} ${r.pagos.length === 1 ? 'pago' : 'pagos'} por ${formatearMonto(lote.moneda as 'PEN', lote.totalCentimos)}. El archivo trae los números de cuenta completos de los proveedores y queda registrado a tu nombre.${aviso}`,
          huella: hashCanonico({ id: lote.id, estado: lote.estado, total: lote.totalCentimos, pagos: r.pagos.map((p) => ({ id: p.id, estado: p.estado, monto: p.montoCentimos, cuenta: p.cuentaDestinoId })).sort((x, y) => x.id.localeCompare(y.id)) }),
        },
      };
    },
    async ejecutar(a, ctx, tx) {
      if (ctx.canal !== 'ui') return rechazo('sin_permiso', 'Los números de cuenta de un lote solo se exportan desde la pantalla.');
      if (!cifrador) return sinClave();
      const lote = await bloquearLote(tx, ctx, a.id, propietarioDe(ctx));
      if (!lote) return noExisteLote();
      const pagos = await pagosDelLote(tx, ctx, a.id, null, true);
      const regla = evaluarExportacion(lote.estado as EstadoDeLote, await comoPagosParaArmar(tx, ctx, pagos));
      if (!regla.ok) return rechazo(regla.codigo, regla.mensaje);
      const f = await filasDeExportacion(tx, ctx, cifrador, pagos);
      if (!f.ok) return f;
      const anterior = lote.estado as EstadoDeLote;
      if (!(await cambiarLote(tx, ctx, a.id, ['armado', 'exportado'], { estado: 'exportado', exportadoPor: ctx.usuarioId, exportadoEn: sqlAhora() }))) return rechazo('conflicto', 'El lote cambió mientras se exportaba: vuelve a intentarlo.');
      const codigo = codigoDeLote(lote.anio, lote.numero);
      const veces = (await contarEventosDeLote(tx, ctx, a.id, 'exportado')) + 1;
      const total = f.filas.reduce((t, x) => t + x.montoCentimos, 0);
      // Los hechos no llevan números de cuenta: solo cuántos pagos y cuánto.
      await anotarEvento(tx, ctx, { entidad: 'lote', loteId: a.id, accion: 'exportado', estadoAnterior: anterior, estadoNuevo: 'exportado', datos: { lote: codigo, pagos: pagos.length, totalCentimos: total, veces } });
      for (const p of pagos) await anotarEvento(tx, ctx, { entidad: 'pago', pagoId: p.id, loteId: a.id, accion: 'exportado', estadoAnterior: 'en_lote', estadoNuevo: 'en_lote', datos: { lote: codigo, veces } });
      const dto = await loteComoDto(tx, ctx, a.id);
      return exito({
        lote: dto,
        archivo: { nombre: nombreDeArchivoDeLote(codigo), tipoMime: 'text/csv' as const, contenido: armarCsv(f.filas) },
        imprimible: { generadoEn: new Date().toISOString(), generadoPor: ctx.usuarioId, vecesExportado: veces, filas: ordenarPorBanco(f.filas), porBanco: totalesPorBanco(f.filas), totalCentimos: total },
      });
    },
  });
}

