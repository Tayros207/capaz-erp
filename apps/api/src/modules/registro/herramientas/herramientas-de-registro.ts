import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { RegistroDeFuentesDeTiempo } from '../../../core/automatizaciones/tipos.js';
import { RegistroDeConsumidores } from '../../../core/eventos/registro-de-consumidores.js';
import { RegistroDeInterpretes } from '../../../core/captura/registro-de-interpretes.js';
import { RegistroDeHerramientas } from '../../../core/herramientas/registro.js';
import { RegistroDeTrabajos } from '../../../core/trabajos/registro-de-trabajos.js';
import { CONSUMIDORES_DE_REGISTRO } from '../consumidores.js';
import { interpreteDeRegistro } from '../dictado/interprete.js';
import { FUENTES_DE_REGISTRO } from '../fuentes.js';
import { deudasAntiguedad } from './antiguedad-herramientas.js';
import { categoriaArchivar, categoriaCrear, categoriaEditar, categoriasListar } from './categorias-herramientas.js';
import { cuentaArchivar, cuentaCrear, cuentaEditar, cuentaMarcarPrincipal, cuentasListar, registroIniciar } from './cuentas-herramientas.js';
import { registroPendientes } from './pendientes-herramientas.js';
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
import { comprobanteAnular, comprobanteRegistrar, comprobantesListar } from './comprobantes-herramientas.js';
import { crearConstanciaEmitir, crearConstanciasListar } from './constancias-herramientas.js';
import { deudasCopiarFijos } from './pagos-fijos-herramientas.js';
import { politicaFiscalGuardar, politicaFiscalVer } from './politica-fiscal-herramientas.js';

export const HERRAMIENTAS_DE_REGISTRO = [
  comprobanteRegistrar,
  comprobanteAnular,
  comprobantesListar,
  politicaFiscalVer,
  politicaFiscalGuardar,
  deudasAntiguedad,
  registroPendientes,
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
  semanaRevisar,
  semanaCerrar,
  deudasCopiarFijos,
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
  ) {}

  onModuleInit(): void {
    this.herramientas.agregar([...HERRAMIENTAS_DE_REGISTRO, crearConstanciaEmitir(this.trabajos), crearConstanciasListar(this.trabajos)]);
    this.consumidores.agregar(CONSUMIDORES_DE_REGISTRO);
    this.fuentes.agregar(FUENTES_DE_REGISTRO);
    this.interpretes.agregar([interpreteDeRegistro]);
  }
}
