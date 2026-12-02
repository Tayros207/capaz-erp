import { Controller, Get, Inject, Logger, Param, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { LimitadorDeFallos } from '../../../core/conectores/limitador.js';
import { POLITICA_DE_CONTENIDO, paginaDeError, paginaDeEspera } from '../../../core/publico/pagina.js';
import { Publica } from '../../../infra/http/decoradores.js';
import { paginaDeSeguimiento, paginaDeSeguimientoNoDisponible } from './plantilla-seguimiento.js';
import { SeguimientoPublico } from './seguimiento.servicio.js';

const FALLOS_POR_MINUTO = 30;

/**
 * Enlace de seguimiento de un pedido: sin sesión, solo lectura. El token es la única llave. El freno (30 fallos por minuto)
 * solo responde a quien trae llaves que no abren: detrás de un proxy todos pueden compartir origen y un cliente no debe quedar fuera.
 */
@Controller('v1/p')
export class SeguimientoPublicoController {
  private readonly registro = new Logger('SeguimientoPublico');
  private readonly fallos = new LimitadorDeFallos(FALLOS_POR_MINUTO, 60_000);

  constructor(@Inject(SeguimientoPublico) private readonly seguimiento: SeguimientoPublico) {}

  @Get(':token')
  @Publica()
  async ver(@Param('token') token: string, @Req() req: Request, @Res() res: Response): Promise<void> {
    const origen = req.ip ?? 'desconocido';
    try {
      const detalle = await this.seguimiento.ver(token);
      if (detalle) return this.html(res, 200, paginaDeSeguimiento(detalle));
      if (this.fallos.bloqueado(origen)) {
        res.setHeader('Retry-After', '60');
        return this.html(res, 429, paginaDeEspera());
      }
      this.fallos.registrar(origen);
      this.html(res, 404, paginaDeSeguimientoNoDisponible());
    } catch (e) {
      this.registro.error(`No se pudo atender el seguimiento: ${e instanceof Error ? e.message : 'error desconocido'}`);
      this.html(res, 500, paginaDeError());
    }
  }

  private html(res: Response, estado: number, cuerpo: string): void {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', POLITICA_DE_CONTENIDO);
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.status(estado).type('text/html; charset=utf-8').send(cuerpo);
  }
}
