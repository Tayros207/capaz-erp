import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { RegistroDeHerramientas } from '../../../core/herramientas/registro.js';
import type { HerramientaRegistrada } from '../../../core/herramientas/tipos.js';
import { acuerdoPagoFijar, acuerdoPagoVer } from './acuerdos-herramientas.js';
import { adelantoAjustar, adelantoDevolucionAnular, adelantoDevolucionesListar, adelantoDevolucionRegistrar } from './adelantos-control-herramientas.js';
import { adelantoAnular, adelantoRegistrar, adelantosListar } from './adelantos-herramientas.js';
import { adelantosAnterioresConfirmar, adelantosAnterioresVer, adelantosSaldar } from './adelantos-saldo-herramientas.js';
import { asistenciaCorregir, asistenciaMarcar, asistenciasListar } from './asistencias-herramientas.js';
import { colaboradorArchivar, colaboradorCrear, colaboradorEditar, colaboradorRestaurar } from './colaboradores-escritura.js';
import { colaboradorVer, colaboradoresListar } from './colaboradores-lectura.js';
import { contratoCrear, contratosListar, contratoTerminar } from './contratos-herramientas.js';
import { pagoPersonalComprobanteGuardar, pagoPersonalComprobanteVer, pagosPersonalResumen } from './pagos-control-herramientas.js';
import { pagoPersonalAnular, pagoPersonalDescartar, pagoPersonalPagar, pagoPersonalPreparar } from './pagos-escritura.js';
import { pagoPersonalVer, pagosPersonalListar, pagosPersonalPeriodo } from './pagos-lectura.js';
import { pagosPersonalPagarVarios } from './pagos-varios.js';
import { personalPendientes } from './personal-pendientes.js';
import { personalResumen } from './resumen-herramienta.js';
import { vacacionesAnular, vacacionesListar, vacacionesResolver, vacacionesSaldo, vacacionesSolicitar } from './vacaciones-herramientas.js';

/** Todas las herramientas del módulo. `personal_pendientes` la descubre «Mi día» por su nombre. */
export const HERRAMIENTAS_DE_PERSONAL: readonly HerramientaRegistrada[] = [
  colaboradorCrear, colaboradorEditar, colaboradorArchivar, colaboradorRestaurar, colaboradoresListar, colaboradorVer,
  asistenciaMarcar, asistenciaCorregir, asistenciasListar,
  adelantoRegistrar, adelantoAnular, adelantosListar,
  personalResumen,
  contratoCrear, contratoTerminar, contratosListar,
  vacacionesSolicitar, vacacionesResolver, vacacionesAnular, vacacionesListar, vacacionesSaldo,
  acuerdoPagoFijar, acuerdoPagoVer,
  pagosPersonalPeriodo, pagoPersonalPreparar, pagoPersonalPagar, pagoPersonalDescartar, pagoPersonalAnular, pagoPersonalVer, pagosPersonalListar,
  adelantosSaldar, adelantosAnterioresVer, adelantosAnterioresConfirmar,
  pagosPersonalPagarVarios, pagoPersonalComprobanteGuardar, pagoPersonalComprobanteVer, pagosPersonalResumen,
  adelantoAjustar, adelantoDevolucionRegistrar, adelantoDevolucionAnular, adelantoDevolucionesListar,
  personalPendientes,
];

/** Las herramientas del módulo de personal. No consume eventos ni tiene fuentes de tiempo. `personal_pendientes` la descubre «Mi día» por su nombre. */
@Injectable()
export class HerramientasDePersonal implements OnModuleInit {
  constructor(@Inject(RegistroDeHerramientas) private readonly registro: RegistroDeHerramientas) {}

  onModuleInit(): void {
    this.registro.agregar([...HERRAMIENTAS_DE_PERSONAL]);
  }
}
