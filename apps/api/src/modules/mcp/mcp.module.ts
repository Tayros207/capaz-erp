import { Inject, Module, type OnModuleInit } from '@nestjs/common';
import { RegistroDeConectores } from '../../core/conectores/registro-de-conectores.js';
import { RegistroDeConsumidores } from '../../core/eventos/registro-de-consumidores.js';
import { HerramientasDeMcp } from './herramientas/herramientas-de-mcp.js';
import { conectorMcp } from './mcp.connector.js';
import { ClienteOAuthController } from './publico/cliente-oauth.controller.js';
import { consumidorDePurga } from './purga.js';
import { ServicioMcp } from './servicio.js';

@Module({ controllers: [ClienteOAuthController], providers: [ServicioMcp, HerramientasDeMcp] })
export class McpModule implements OnModuleInit {
  constructor(
    @Inject(RegistroDeConectores) private readonly conectores: RegistroDeConectores,
    @Inject(RegistroDeConsumidores) private readonly consumidores: RegistroDeConsumidores,
    @Inject(ServicioMcp) private readonly servicio: ServicioMcp,
  ) {}

  onModuleInit(): void {
    this.conectores.agregar(conectorMcp);
    this.consumidores.agregar([consumidorDePurga(this.servicio)]);
  }
}
