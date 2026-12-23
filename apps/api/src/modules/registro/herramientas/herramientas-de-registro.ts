import { Inject, Injectable, Optional, type OnModuleInit } from '@nestjs/common';
import { RegistroDeFuentesDeTiempo } from '../../../core/automatizaciones/tipos.js';
import { Cifrador } from '../../../core/conectores/cifrado.js';
import { CIFRADOR } from '../../../core/conectores/tokens.js';
import { RegistroDeDocumentosDeCompra } from '../../../core/documentos-de-compra/registro-de-documentos.js';
import { RegistroDeConsumidores } from '../../../core/eventos/registro-de-consumidores.js';
import { RegistroDeInterpretes } from '../../../core/captura/registro-de-interpretes.js';
import { RegistroDeHerramientas } from '../../../core/herramientas/registro.js';
import { RegistroDePedidosDelPeriodo } from '../../../core/pedidos-del-periodo/registro-de-pedidos.js';
import { RegistroDeTrabajos } from '../../../core/trabajos/registro-de-trabajos.js';
import { CONSUMIDORES_DE_REGISTRO } from '../consumidores.js';
import { interpreteDeRegistro } from '../dictado/interprete.js';
import { FUENTES_DE_REGISTRO } from '../fuentes.js';
import { deudasAntiguedad } from './antiguedad-herramientas.js';
import { categoriaArchivar, categoriaCrear, categoriaEditar, categoriasListar } from './categorias-herramientas.js';
import { cuentaArchivar, cuentaCrear, cuentaEditar, cuentaMarcarPrincipal, cuentasListar, registroIniciar } from './cuentas-herramientas.js';
import { crearRegistroPendientes } from './pendientes-herramientas.js';
import { deudaAbonar } from './deudas-abonar.js';
import { deudaAnularConPagos } from './deudas-anular-todo.js';
import { deudaCrearConAdelanto } from './deudas-con-adelanto.js';
import { deudaAnular, deudaCrear, deudaEditar } from './deudas-escritura.js';
import { deudaAjustar, deudaAjustesListar } from './deudas-ajuste.js';
import { deudasListar, deudaVer } from './deudas-lectura.js';
import { movimientoCorregir } from './movimientos-correccion.js';
import { movimientoAnular, movimientoRegistrar } from './movimientos-escritura.js';
import { movimientoRestaurar } from './movimientos-restauracion.js';
import { movimientosListar, movimientoVer } from './movimientos-lectura.js';
import { cuentasTransferir } from './transferencias.js';
import { cajaDelDia, registroResumen } from './reportes-herramientas.js';
import { registroCoberturaDelMes } from './cobertura-herramientas.js';
import { semanaRevisar } from './cierre-revisar.js';
import { semanaCerrar } from './cierre-cerrar.js';
import { crearBoletasDeCompraResumen } from './boletas-resumen.js';
import { comprobanteAnular, comprobanteCorregir, comprobanteRegistrar, comprobantesListar } from './comprobantes-herramientas.js';
import { comprobanteEnlacesVer } from './enlaces-de-compra.js';
import { crearConstanciaEmitir, crearConstanciasListar } from './constancias-herramientas.js';
import { deudasCopiarFijos } from './pagos-fijos-herramientas.js';
import { politicaFiscalGuardar, politicaFiscalVer } from './politica-fiscal-herramientas.js';
import { cuentasProveedorListar } from './cuentas-proveedor-lectura.js';
import { crearHerramientasDeCuentasDeProveedor } from './cuentas-proveedor-escritura.js';
import { pagoEditar, pagoAnular } from './pago-editar-anular.js';
import { pagoProgramar } from './pago-programar.js';
import { pagosAprobar, pagosRechazar } from './pagos-aprobacion-herramientas.js';
import { pagosConfigCambiar } from './pagos-config-cambiar.js';
import { pagoVer, pagosConfigVer, pagosListar } from './pagos-lectura.js';
import { loteArmar } from './lotes-armar.js';
import { crearLoteExportar } from './lotes-exportar.js';
import { loteSacarPago, loteAnular } from './lotes-cambios.js';
import { loteVer, lotesListar } from './lotes-lectura.js';
import { pagoComprobanteSubir, pagoComprobantesVer } from './pago-comprobantes.js';
import { pagoMarcarFallido } from './pago-marcar-fallido.js';
import { pagoMarcarPagado } from './pago-marcar-pagado.js';
import { pagosHistorial, pagosResumen } from './pagos-resumen-herramientas.js';
import { crearTributosAnalizar, crearTributosSimular } from './tributos-analisis.js';
import { crearTributosAcumulado, crearTributosEstimar } from './tributos-herramientas.js';
import { ventaCalcular } from './venta-calcular.js';

export const HERRAMIENTAS_DE_REGISTRO = [
  comprobanteRegistrar,
  comprobanteAnular,
  comprobanteCorregir,
  comprobantesListar,
  comprobanteEnlacesVer,
  politicaFiscalVer,
  politicaFiscalGuardar,
  deudasAntiguedad,
  registroIniciar,
  cuentasListar,
  cuentaCrear,
  cuentaEditar,
  cuentaArchivar,
  cuentaMarcarPrincipal,
  categoriasListar,
  categoriaCrear,
  categoriaEditar,
  categoriaArchivar,
  movimientoRegistrar,
  movimientoVer,
  movimientosListar,
  movimientoAnular,
  movimientoCorregir,
  movimientoRestaurar,
  cuentasTransferir,
  deudaCrear,
  deudaVer,
  deudasListar,
  deudaEditar,
  deudaAjustar,
  deudaAjustesListar,
  deudaAbonar,
  deudaCrearConAdelanto,
  deudaAnular,
  deudaAnularConPagos,
  cajaDelDia,
  registroResumen,
  registroCoberturaDelMes,
  ventaCalcular,
  semanaRevisar,
  semanaCerrar,
  deudasCopiarFijos,
  // Pagos a proveedores (0051). Las que cifran o descifran números de cuenta se arman con el cifrador, abajo.
  cuentasProveedorListar,
  pagosListar,
  pagoVer,
  pagoProgramar,
  pagoEditar,
  pagoAnular,
  pagosAprobar,
  pagosRechazar,
  pagosConfigVer,
  pagosConfigCambiar,
  // Lotes, pagado, comprobantes, resumen e historial (P3). `lote_exportar` descifra números de cuenta: se arma con el cifrador, abajo.
  loteArmar,
  lotesListar,
  loteVer,
  loteSacarPago,
  loteAnular,
  pagoMarcarPagado,
  pagoMarcarFallido,
  pagoComprobanteSubir,
  pagoComprobantesVer,
  pagosResumen,
  pagosHistorial,
] as const;

/** Todo lo que el módulo `registro` aporta al servidor: herramientas, consumidores de eventos y fuentes de tiempo. */
@Injectable()
export class HerramientasDeRegistro implements OnModuleInit {
  constructor(
    @Inject(RegistroDeHerramientas) private readonly herramientas: RegistroDeHerramientas,
    @Inject(RegistroDeConsumidores) private readonly consumidores: RegistroDeConsumidores,
    @Inject(RegistroDeFuentesDeTiempo) private readonly fuentes: RegistroDeFuentesDeTiempo,
    @Inject(RegistroDeInterpretes) private readonly interpretes: RegistroDeInterpretes,
    @Inject(RegistroDeTrabajos) private readonly trabajos: RegistroDeTrabajos,
    @Inject(RegistroDeDocumentosDeCompra) private readonly documentos: RegistroDeDocumentosDeCompra,
    @Inject(RegistroDePedidosDelPeriodo) private readonly pedidos: RegistroDePedidosDelPeriodo,
    @Optional() @Inject(CIFRADOR) private readonly cifrador: Cifrador | null,
  ) {}

  onModuleInit(): void {
    this.herramientas.agregar([
      ...HERRAMIENTAS_DE_REGISTRO,
      crearConstanciaEmitir(this.trabajos),
      crearConstanciasListar(this.trabajos),
      crearBoletasDeCompraResumen(this.documentos),
      crearRegistroPendientes({ documentos: this.documentos, pedidos: this.pedidos }),
      crearTributosEstimar(this.documentos, this.pedidos),
      crearTributosAcumulado(this.documentos),
      crearTributosAnalizar(this.documentos, this.pedidos),
      crearTributosSimular(this.documentos, this.pedidos),
      ...crearHerramientasDeCuentasDeProveedor(this.cifrador ?? null),
      crearLoteExportar(this.cifrador ?? null),
    ]);
    this.consumidores.agregar(CONSUMIDORES_DE_REGISTRO);
    this.fuentes.agregar(FUENTES_DE_REGISTRO);
    this.interpretes.agregar([interpreteDeRegistro]);
  }
}
