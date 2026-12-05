import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { RegistroDeHerramientas } from '../../../core/herramientas/registro.js';
import { ServicioMcp } from '../servicio.js';
import { herramientasDeCuentas } from './cuentas.js';
import { herramientasDeLlamadas } from './llamadas.js';
import { herramientasDeOperaciones } from './operaciones.js';
import { herramientasDeServidores } from './servidores.js';

/** Todas las herramientas del módulo: una por contrato de `contratos/mcp.ts`. */
export const crearHerramientasDeMcp = (s: ServicioMcp) => [...herramientasDeServidores(s), ...herramientasDeCuentas(s), ...herramientasDeOperaciones(s), ...herramientasDeLlamadas(s)];

@Injectable()
export class HerramientasDeMcp implements OnModuleInit {
  constructor(
    @Inject(RegistroDeHerramientas) private readonly registro: RegistroDeHerramientas,
    @Inject(ServicioMcp) private readonly servicio: ServicioMcp,
  ) {}

  onModuleInit(): void {
    this.registro.agregar(crearHerramientasDeMcp(this.servicio));
  }
}
