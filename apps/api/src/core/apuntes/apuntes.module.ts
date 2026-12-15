import { Module } from '@nestjs/common';
import { HerramientasDeApuntes } from './herramientas/herramientas-de-apuntes.js';

@Module({ providers: [HerramientasDeApuntes] })
export class ApuntesModule {}
