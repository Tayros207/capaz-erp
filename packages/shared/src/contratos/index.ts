import type { z } from 'zod';
import type { ContratoDeHerramienta } from '../herramientas.js';
import { contratosDeEmpresa, eventosDeEmpresa } from './empresa.js';
import { contratosDeModulos, eventosDeModulos } from './modulos.js';
import { contratosDeAuditoria, eventosDeAuditoria } from './auditoria.js';
import { contratosDeMiembros, eventosDeMiembros } from './miembros.js';
import { contratosDeClientes, eventosDeClientes } from './clientes.js';
import { contratosDeProductos, eventosDeProductos } from './productos.js';
import { contratosDeMaestrosAmpliados, eventosDeMaestrosAmpliados } from './maestros-ampliados.js';
import { contratosDeProduccion, eventosDeProduccion } from './produccion.js';
import { contratosDePersonalContratos, eventosDePersonalContratos } from './personal-contratos.js';
import { contratosDePersonalPagos, eventosDePersonalPagos } from './personal-pagos.js';
import { contratosDePersonalPagosControl, eventosDePersonalPagosControl } from './personal-pagos-control.js';
import { contratosDeRegistroAntiguedad } from './registro-antiguedad.js';
import { contratosDeClientesFusion, eventosDeClientesFusion } from './clientes-fusion.js';
import { contratosDeInsumosOperaciones, eventosDeInsumosOperaciones } from './insumos-operaciones.js';
import { contratosDeComprasOperaciones, eventosDeComprasOperaciones } from './compras-operaciones.js';
import { contratosDeSucursales, eventosDeSucursales } from './sucursales.js';
import { contratosDeBorradores, eventosDeBorradores } from './borradores.js';
import { contratosDeConexiones, eventosDeConexiones } from './conexiones.js';
import { contratosDeAutomatizaciones, eventosDeAutomatizaciones } from './automatizaciones.js';
import { contratosDeIntercambio, eventosDeIntercambio } from './intercambio.js';
import { contratosDePlataforma, eventosDePlataforma } from './plataforma.js';
import { contratosDeRegistro, eventosDeRegistro } from './registro.js';
import { contratosDeRegistroConstancias } from './registro-constancias.js';
import { contratosDeCrm, eventosDeCrm } from './crm.js';
import { contratosDeOrdenes, eventosDeOrdenes } from './ordenes.js';
import { contratosDeGuias, eventosDeGuias } from './ordenes-guias.js';
import { contratosDeOrdenesCorreccion } from './ordenes-correccion.js';
import { contratosDeOrdenesImportacion } from './ordenes-importacion.js';
import { contratosDeOrdenesEnlaces } from './ordenes-enlaces.js';
import { contratosDeProduccionMaquinas } from './produccion-maquinas.js';
import { contratosDeInsumos, eventosDeInsumos } from './insumos.js';
import { contratosDeCompras, eventosDeCompras } from './compras.js';
import { contratosDePersonal, eventosDePersonal } from './personal.js';
import { contratosDeReportes, eventosDeReportes } from './reportes.js';
import { contratosDeCaptura, eventosDeCaptura } from './captura.js';
import { contratosDeCotizador, eventosDeCotizador } from './cotizador.js';
import { contratosDeCotizadorCuadro } from './cotizador-cuadro.js';
import { contratosDeCotizadorTaller } from './cotizador-taller.js';
import { contratosDeCotizadorEnlaces } from './cotizador-enlaces.js';
import { contratosDePreciosAnteriores } from './precios-anteriores.js';
import { contratosDeMiDia } from './mi-dia.js';
import { contratosDeAgente } from './agente.js';
import { contratosDeMcp, eventosDeMcp } from './mcp.js';
import { contratosDePreciosDeProveedor, eventosDePreciosDeProveedor } from './precios-proveedor.js';
import { contratosDePagos, eventosDePagos } from './pagos.js';
import { contratosDeEtapas, eventosDeEtapas } from './etapas.js';
import { contratosDeApuntes, eventosDeApuntes } from './apuntes.js';
import { contratosDeLotesDePago } from './pagos-lotes.js';

export * from './ficha-de-maquina.js';
export * from './empresa.js';
export * from './modulos.js';
export * from './auditoria.js';
export * from './miembros.js';
export * from './clientes.js';
export * from './productos.js';
export * from './maestros-ampliados.js';
export * from './precios-proveedor.js';
export * from './pagos.js';
export * from './etapas.js';
export * from './apuntes.js';
export * from './pagos-lotes.js';
export * from './clientes-fusion.js';
export * from './produccion.js';
export * from './personal-contratos.js';
export * from './personal-pagos.js';
export * from './personal-pagos-control.js';
export * from './registro-antiguedad.js';
export * from './insumos-operaciones.js';
export * from './compras-operaciones.js';
export * from './sucursales.js';
export * from './borradores.js';
export * from './conexiones.js';
export * from './automatizaciones.js';
export * from './intercambio.js';
export * from './plataforma.js';
export * from './registro.js';
export * from './registro-constancias.js';
export * from './crm.js';
export * from './ordenes.js';
export * from './ordenes-guias.js';
export * from './ordenes-correccion.js';
export * from './ordenes-importacion.js';
export * from './ordenes-enlaces.js';
export * from './produccion-maquinas.js';
export * from './insumos.js';
export * from './compras.js';
export * from './personal.js';
export * from './reportes.js';
export * from './captura.js';
export * from './cotizador.js';
export * from './cotizador-cuadro.js';
export * from './cotizador-cuadro-vista.js';
export * from './cotizador-taller.js';
export * from './cotizador-enlaces.js';
export * from './precios-anteriores.js';
export * from './mi-dia.js';
export * from './agente.js';
export * from './mcp.js';

// Cada área aporta sus contratos y sus eventos; agregar uno solo obliga a editar el archivo del área.
export const CONTRATOS = {
  ...contratosDeEmpresa,
  ...contratosDeModulos,
  ...contratosDeAuditoria,
  ...contratosDeMiembros,
  ...contratosDeClientes,
  ...contratosDeProductos,
  ...contratosDeMaestrosAmpliados,
  ...contratosDePreciosDeProveedor,
  ...contratosDePagos,
  ...contratosDeEtapas,
  ...contratosDeApuntes,
  ...contratosDeLotesDePago,
  ...contratosDeClientesFusion,
  ...contratosDeProduccion,
  ...contratosDePersonalContratos,
  ...contratosDePersonalPagos,
  ...contratosDePersonalPagosControl,
  ...contratosDeRegistroAntiguedad,
  ...contratosDeInsumosOperaciones,
  ...contratosDeComprasOperaciones,
  ...contratosDeSucursales,
  ...contratosDeBorradores,
  ...contratosDeConexiones,
  ...contratosDeAutomatizaciones,
  ...contratosDeIntercambio,
  ...contratosDeRegistro,
  ...contratosDeRegistroConstancias,
  ...contratosDeCrm,
  ...contratosDeOrdenes,
  ...contratosDeGuias,
  ...contratosDeOrdenesCorreccion,
  ...contratosDeOrdenesImportacion,
  ...contratosDeOrdenesEnlaces,
  ...contratosDeProduccionMaquinas,
  ...contratosDeInsumos,
  ...contratosDeCompras,
  ...contratosDePersonal,
  ...contratosDeReportes,
  ...contratosDeCaptura,
  ...contratosDeCotizador,
  ...contratosDeCotizadorTaller,
  ...contratosDeCotizadorEnlaces,
  ...contratosDeCotizadorCuadro,
  ...contratosDePreciosAnteriores,
  ...contratosDeMiDia,
  ...contratosDeAgente,
  ...contratosDeMcp,
} as const satisfies Record<string, ContratoDeHerramienta>;

/** Herramientas de la consola de plataforma: viven aparte (rol de plataforma). */
export const CONTRATOS_DE_PLATAFORMA = { ...contratosDePlataforma } as const satisfies Record<string, ContratoDeHerramienta>;

export const EVENTOS = {
  ...eventosDeEmpresa,
  ...eventosDeModulos,
  ...eventosDeAuditoria,
  ...eventosDeMiembros,
  ...eventosDeClientes,
  ...eventosDeProductos,
  ...eventosDeMaestrosAmpliados,
  ...eventosDePreciosDeProveedor,
  ...eventosDePagos,
  ...eventosDeEtapas,
  ...eventosDeApuntes,
  ...eventosDeClientesFusion,
  ...eventosDeProduccion,
  ...eventosDePersonalContratos,
  ...eventosDePersonalPagos,
  ...eventosDePersonalPagosControl,
  ...eventosDeInsumosOperaciones,
  ...eventosDeComprasOperaciones,
  ...eventosDeSucursales,
  ...eventosDeBorradores,
  ...eventosDeConexiones,
  ...eventosDeAutomatizaciones,
  ...eventosDeIntercambio,
  ...eventosDePlataforma,
  ...eventosDeRegistro,
  ...eventosDeCrm,
  ...eventosDeOrdenes,
  ...eventosDeGuias,
  ...eventosDeInsumos,
  ...eventosDeCompras,
  ...eventosDePersonal,
  ...eventosDeReportes,
  ...eventosDeCaptura,
  ...eventosDeCotizador,
  ...eventosDeMcp,
} as const satisfies Record<string, z.ZodType>;

export type NombreDeHerramienta = keyof typeof CONTRATOS;
export type EntradaDe<N extends NombreDeHerramienta> = z.input<(typeof CONTRATOS)[N]['entrada']>;
export type ArgsDe<N extends NombreDeHerramienta> = z.output<(typeof CONTRATOS)[N]['entrada']>;
export type SalidaDe<N extends NombreDeHerramienta> = z.output<(typeof CONTRATOS)[N]['salida']>;
export type TipoDeEvento = keyof typeof EVENTOS;
export type CargaDe<T extends TipoDeEvento> = z.output<(typeof EVENTOS)[T]>;

/**
 * Eventos que NUNCA salen del ERP: solo los escuchan consumidores internos y los webhooks de salida no los entregan, aunque
 * estén suscritos a todo (`*`) o a su familia. `miembro.quitado` lleva el id interno de una persona y existe para purgar lo suyo.
 */
export const EVENTOS_SOLO_INTERNOS: ReadonlySet<string> = new Set<TipoDeEvento>(['miembro.quitado']);
