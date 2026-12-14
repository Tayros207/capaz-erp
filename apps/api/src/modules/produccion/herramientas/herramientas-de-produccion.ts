import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { RegistroDeHerramientas } from '../../../core/herramientas/registro.js';
import { RegistroDeTrabajos } from '../../../core/trabajos/registro-de-trabajos.js';
import { trabajoDeLaOrden } from '../trabajo.js';
import { ordenAnular, ordenCobrar, ordenCrear, ordenEditar, ordenEstado } from './ordenes-escritura.js';
import { ordenesListar, ordenVer } from './ordenes-lectura.js';
import { ordenesPreciosAnteriores } from './precios-anteriores.js';
import { produccionPendientes } from './ordenes-pendientes.js';
import { mantenimientoAnotar, mantenimientoAnular, maquinaDeTallerParar, maquinaDeTallerReactivar } from './mantenimientos.js';
import { maquinaDeTallerArchivar, maquinaDeTallerCrear, maquinaDeTallerEditar, maquinaDeTallerRestaurar } from './maquinas-escritura.js';
import { maquinaDeTallerVer, maquinasDeTallerListar } from './maquinas-lectura.js';

export const HERRAMIENTAS_DE_PRODUCCION = [
  ordenesListar, ordenVer, ordenCrear, ordenEditar, ordenEstado, ordenCobrar, ordenAnular, ordenesPreciosAnteriores, produccionPendientes,
  maquinasDeTallerListar, maquinaDeTallerVer, maquinaDeTallerCrear, maquinaDeTallerEditar, maquinaDeTallerArchivar, maquinaDeTallerRestaurar,
  maquinaDeTallerParar, maquinaDeTallerReactivar, mantenimientoAnotar, mantenimientoAnular,
] as const;

/** Las herramientas del módulo de producción y su lector de trabajos. No consume eventos: los emite para Finanzas. */
@Injectable()
export class HerramientasDeProduccion implements OnModuleInit {
  constructor(
    @Inject(RegistroDeHerramientas) private readonly registro: RegistroDeHerramientas,
    @Inject(RegistroDeTrabajos) private readonly trabajos: RegistroDeTrabajos,
  ) {}

  onModuleInit(): void {
    this.registro.agregar([...HERRAMIENTAS_DE_PRODUCCION]);
    this.trabajos.agregar(trabajoDeLaOrden);
  }
}
