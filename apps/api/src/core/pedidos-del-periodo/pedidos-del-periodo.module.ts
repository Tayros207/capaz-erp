import { Global, Module } from '@nestjs/common';
import { RegistroDePedidosDelPeriodo } from './registro-de-pedidos.js';

/** Global: Pedidos declara cómo leer sus ventas inyectando `RegistroDePedidosDelPeriodo` en `onModuleInit`. */
@Global()
@Module({ providers: [RegistroDePedidosDelPeriodo], exports: [RegistroDePedidosDelPeriodo] })
export class PedidosDelPeriodoModule {}
