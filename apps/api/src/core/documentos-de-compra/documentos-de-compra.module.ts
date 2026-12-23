import { Global, Module } from '@nestjs/common';
import { RegistroDeDocumentosDeCompra } from './registro-de-documentos.js';

/** Global: Compras declara cómo leer sus facturas y boletas inyectando `RegistroDeDocumentosDeCompra` en `onModuleInit`. */
@Global()
@Module({ providers: [RegistroDeDocumentosDeCompra], exports: [RegistroDeDocumentosDeCompra] })
export class DocumentosDeCompraModule {}
