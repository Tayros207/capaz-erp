import { Controller, Get, Inject, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Publica } from '../../../infra/http/decoradores.js';
import { ErrorDeNegocio } from '../../../infra/http/error-de-negocio.js';
import { documentoDeCliente } from '../domain/reglas-oauth.js';
import { NOMBRE_DEL_CLIENTE, ServicioMcp } from '../servicio.js';

/**
 * El documento de metadatos de Capaz como cliente OAuth (Client ID Metadata Document): su propia dirección es el
 * `client_id`. Público porque lo lee el servidor de autorización, sin sesión. No lleva ningún secreto. Con el módulo
 * apagado en el servidor, no existe.
 */
@Controller('v1/mcp')
export class ClienteOAuthController {
  constructor(@Inject(ServicioMcp) private readonly servicio: ServicioMcp) {}

  @Get('cliente-oauth.json')
  @Publica()
  documento(@Res({ passthrough: true }) res: Response): Record<string, unknown> {
    if (!this.servicio.encendido) throw new ErrorDeNegocio('no_encontrado');
    res.setHeader('Cache-Control', 'public, max-age=300');
    const { redirectUri, sitio } = this.servicio.configDeCliente();
    return documentoDeCliente({ nombre: NOMBRE_DEL_CLIENTE, redirectUri, clientId: this.servicio.direccionDelDocumento(), sitio });
  }
}
