import { exito, rechazo, type ComprobanteDePagoDto } from '@capaz/shared';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { admiteComprobantes, revisarArchivoDeComprobante } from '../domain/pagos-comprobantes.js';
import type { EstadoDePago } from '../domain/pagos-estados.js';
import { comprobantesDelPago, insertarComprobante, verComprobante, type ComprobanteDePago } from '../repositories/pagos-comprobantes.repository.js';
import { anotarEvento } from '../repositories/pagos-eventos.repository.js';
import { verPago } from '../repositories/pagos.repository.js';
import { MODULO, propietarioDe } from './comun.js';
import { ID_DE_PAGO_DE_EJEMPLO, noExistePago, rechazoDePago } from './pagos-comun.js';

// Comprobantes de un pago: la factura del proveedor o el comprobante del banco (número de operación y/o archivo). Solo se
// agregan: si se subió mal, se sube otro. Los datos del comprobante los ve quien puede ver pagos; el CONTENIDO del archivo
// (una foto de un voucher o una factura) solo quien puede pagar o aprobar (`registro:pagos_ejecutar` o `registro:pagos_aprobar`).

const PERMISOS_PARA_VER_ARCHIVOS = ['registro:pagos_ejecutar', 'registro:pagos_aprobar'];

const aDto = (f: ComprobanteDePago): ComprobanteDePagoDto => ({
  id: f.id,
  pagoId: f.pagoId,
  tipo: f.tipo as ComprobanteDePagoDto['tipo'],
  numeroDeOperacion: f.numeroDeOperacion,
  archivoNombre: f.archivoNombre,
  archivoTipo: f.archivoTipo,
  archivoCaracteres: f.archivoCaracteres,
  archivoDataUrl: f.archivoDataUrl,
  subidoPor: f.subidoPor,
  subidoEn: f.subidoEn.toISOString(),
});

export const pagoComprobanteSubir = definirHerramienta('pago_comprobante_subir', {
  modulo: MODULO,
  permiso: 'registro:pagos_ejecutar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Subir el comprobante de un pago',
    paraQueSirve: 'Agrega a un pago la factura del proveedor o el comprobante del banco: el número de operación, un archivo (PNG, JPEG, WebP o PDF de hasta 150 000 caracteres) o ambos. Los comprobantes no se editan ni se borran: si uno salió mal, se sube otro.',
    cuandoUsarla: 'Al guardar la factura de un pago pendiente o aprobado, o el voucher de un pago que ya se hizo.',
    campos: [
      { nombre: 'pagoId', queSeAnota: 'Identificador del pago.', ejemplo: ID_DE_PAGO_DE_EJEMPLO },
      { nombre: 'tipo', queSeAnota: 'factura o comprobante.', ejemplo: 'factura' },
      { nombre: 'numeroDeOperacion', queSeAnota: 'Número de operación o de la factura, hasta 60 caracteres (este o el archivo es obligatorio).', ejemplo: 'F001-00458' },
      { nombre: 'archivo', queSeAnota: 'El archivo como { nombre, dataUrl } con dataUrl en data:…;base64,… (png, jpeg, webp o pdf).', ejemplo: '{"nombre":"factura.pdf","dataUrl":"data:application/pdf;base64,JVBERi0xLjQ..."}' },
    ],
    ejemploTecleado: 'subir la factura F001-00458 al pago PAG-2026-0007',
    ejemploHablado: 'guarda la factura de Papelera Lima en el pago siete',
    erroresComunes: ['Falta el número de operación y el archivo: hace falta al menos uno.', 'El archivo no es PNG, JPEG, WebP ni PDF, o su contenido no es de ese tipo.', 'El archivo pasa de 150 000 caracteres.', 'Un pago anulado o rechazado no recibe comprobantes.'],
    relacionadas: ['pago_comprobantes_ver', 'pago_marcar_pagado', 'pago_ver'],
  },
  auditar: (a, d) => ({ entidadTipo: 'pago', entidadId: a.pagoId, resumen: d ? { tipo: d.tipo, conArchivo: d.archivoNombre !== null, conOperacion: d.numeroDeOperacion !== null } : undefined }),
  async ejecutar(a, ctx, tx) {
    const pago = await verPago(tx, ctx, a.pagoId, propietarioDe(ctx));
    if (!pago) return noExistePago();
    const admite = admiteComprobantes(pago.estado as EstadoDePago);
    if (!admite.ok) return rechazoDePago(admite);
    if (a.archivo) {
      const archivo = revisarArchivoDeComprobante(a.archivo.dataUrl);
      if (!archivo.ok) return rechazoDePago(archivo);
    }
    const id = await insertarComprobante(tx, ctx, { pagoId: pago.id, tipo: a.tipo, numeroDeOperacion: a.numeroDeOperacion ?? null, archivo: a.archivo ?? null });
    await anotarEvento(tx, ctx, {
      entidad: 'pago',
      pagoId: pago.id,
      loteId: pago.loteId ?? undefined,
      accion: 'comprobante',
      estadoAnterior: pago.estado,
      estadoNuevo: pago.estado,
      datos: { comprobanteId: id, tipo: a.tipo, numeroDeOperacion: a.numeroDeOperacion ?? null, archivoNombre: a.archivo?.nombre ?? null },
    });
    const f = await verComprobante(tx, ctx, id);
    if (!f) throw new Error('El comprobante guardado no se pudo leer.');
    return exito(aDto(f));
  },
});

export const pagoComprobantesVer = definirHerramienta('pago_comprobantes_ver', {
  modulo: MODULO,
  permiso: 'registro:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Ver los comprobantes de un pago',
    paraQueSirve: 'Lista las facturas y comprobantes de un pago, del más reciente al más antiguo: tipo, número de operación, nombre y tipo del archivo, quién lo subió y cuándo. El contenido del archivo solo se entrega con «incluirArchivo» y a quien puede pagar o aprobar pagos.',
    cuandoUsarla: 'Para revisar qué respalda un pago, o para mostrar la foto del voucher.',
    campos: [
      { nombre: 'pagoId', queSeAnota: 'Identificador del pago.', ejemplo: ID_DE_PAGO_DE_EJEMPLO },
      { nombre: 'incluirArchivo', queSeAnota: 'true para traer el archivo completo (por defecto false: cada archivo pesa hasta 150 KB).', ejemplo: 'false' },
    ],
    ejemploTecleado: 'ver los comprobantes del pago PAG-2026-0007',
    ejemploHablado: 'qué respaldo tiene el pago siete',
    erroresComunes: ['El pago no existe, es de otra empresa o no lo programaste tú.', 'Tu acceso es solo de lectura: no puedes ver el contenido de los archivos.'],
    relacionadas: ['pago_comprobante_subir', 'pago_ver'],
  },
  async ejecutar(a, ctx, tx) {
    if (a.incluirArchivo && !PERMISOS_PARA_VER_ARCHIVOS.some((p) => ctx.permisos.includes(p))) {
      return rechazo('sin_permiso', 'Ver el archivo de un comprobante es de quien puede pagar o aprobar pagos.');
    }
    const pago = await verPago(tx, ctx, a.pagoId, propietarioDe(ctx));
    if (!pago) return noExistePago();
    return exito({ items: (await comprobantesDelPago(tx, ctx, pago.id, a.incluirArchivo)).map(aDto) });
  },
});
