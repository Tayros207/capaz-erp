import { Module } from '@nestjs/common';
import { HerramientasDeOrdenes } from './herramientas/herramientas-de-ordenes.js';
import { SeguimientoPublicoController } from './publico/seguimiento.controller.js';
import { SeguimientoPublico } from './publico/seguimiento.servicio.js';

@Module({ controllers: [SeguimientoPublicoController], providers: [HerramientasDeOrdenes, SeguimientoPublico] })
export class OrdenesModule {}
