import { Global, Module } from '@nestjs/common';
import { RegistroDeTrabajos } from './registro-de-trabajos.js';

/** Global: los módulos declaran cómo leer sus trabajos inyectando `RegistroDeTrabajos` en `onModuleInit`. */
@Global()
@Module({ providers: [RegistroDeTrabajos], exports: [RegistroDeTrabajos] })
export class TrabajosModule {}
