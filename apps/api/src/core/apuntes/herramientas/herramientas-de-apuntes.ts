import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { RegistroDeHerramientas } from '../../herramientas/registro.js';
import { HERRAMIENTAS_DE_ESCRITURA_DE_APUNTES } from './apuntes-escritura.js';
import { apuntesListar, apunteHistorial } from './apuntes-lectura.js';

/** Las herramientas de los apuntes del tablero de trabajo. */
@Injectable()
export class HerramientasDeApuntes implements OnModuleInit {
  constructor(@Inject(RegistroDeHerramientas) private readonly registro: RegistroDeHerramientas) {}

  onModuleInit(): void {
    this.registro.agregar([apuntesListar, apunteHistorial, ...HERRAMIENTAS_DE_ESCRITURA_DE_APUNTES]);
  }
}
