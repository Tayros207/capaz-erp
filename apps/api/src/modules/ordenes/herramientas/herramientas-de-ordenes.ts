import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { RegistroDeFuentesDeTiempo } from '../../../core/automatizaciones/tipos.js';
import { RegistroDeConsumidores } from '../../../core/eventos/registro-de-consumidores.js';
import { EjecutorDeHerramientas } from '../../../core/herramientas/ejecutor.js';
import { RegistroDeHerramientas } from '../../../core/herramientas/registro.js';
import { Invocador } from '../../../core/intercambio/invocador.js';
import { RegistroDePedidosDelPeriodo } from '../../../core/pedidos-del-periodo/registro-de-pedidos.js';
import { RegistroDeTrabajos } from '../../../core/trabajos/registro-de-trabajos.js';
import { CONFIG, type Config } from '../../../infra/config/config.js';
import { CONSUMIDORES_DE_ORDENES } from '../consumidores.js';
import { entregaVence } from '../fuentes.js';
import { PEDIDOS_DEL_PERIODO } from '../pedidos-del-periodo.js';
import { trabajoDelPedido } from '../trabajo.js';
import { pedidoAnotar, pedidoCrear, pedidoEditar } from './pedidos-escritura.js';
import { pedidoEditarDatos } from './pedidos-datos.js';
import { pedidoCorregir } from './pedidos-correccion.js';
import { pedidoCorreccionesListar } from './pedidos-correcciones-lectura.js';
import { pedidoCambiarEstado, pedidoCancelar, pedidoConfirmar } from './pedidos-estado.js';
import { HERRAMIENTAS_DE_CONFIGURACION_DE_ETAPAS } from './etapas-config.js';
import { pedidoCambiarEtapa } from './pedido-cambiar-etapa.js';
import { crearHerramientasDeHistorial } from './pedidos-historial.js';
import { pedidosPreciosAnteriores } from './pedidos-precios-anteriores.js';
import { ordenesPendientes } from './pedidos-pendientes.js';
import { guiaAnular, guiaEmitir } from './guias-escritura.js';
import { crearHerramientasDeEnlacesDePedido } from './pedidos-enlaces.js';
import { guiaPreparar, guiaVer, guiasListar } from './guias-lectura.js';
import { ordenesResumen, pedidoVer, pedidosListar } from './pedidos-lectura.js';

/** Las herramientas, la fuente de tiempo, el lector de trabajos y los consumidores del puente cotización → pedido. */
@Injectable()
export class HerramientasDeOrdenes implements OnModuleInit {
  constructor(
    @Inject(RegistroDeHerramientas) private readonly registro: RegistroDeHerramientas,
    @Inject(RegistroDeConsumidores) private readonly consumidores: RegistroDeConsumidores,
    @Inject(RegistroDeFuentesDeTiempo) private readonly fuentes: RegistroDeFuentesDeTiempo,
    @Inject(EjecutorDeHerramientas) private readonly ejecutor: EjecutorDeHerramientas,
    @Inject(CONFIG) private readonly config: Pick<Config, 'BETTER_AUTH_URL'>,
    @Inject(RegistroDeTrabajos) private readonly trabajos: RegistroDeTrabajos,
    @Inject(RegistroDePedidosDelPeriodo) private readonly pedidosDelPeriodo: RegistroDePedidosDelPeriodo,
  ) {}

  onModuleInit(): void {
    this.registro.agregar([pedidoCrear, pedidoEditar, pedidoEditarDatos, pedidoCorregir, pedidoCorreccionesListar, pedidoVer, pedidosListar, pedidoAnotar, pedidoConfirmar, pedidoCambiarEstado, pedidoCambiarEtapa, ...HERRAMIENTAS_DE_CONFIGURACION_DE_ETAPAS, pedidoCancelar, ordenesResumen, pedidosPreciosAnteriores, ordenesPendientes, guiaPreparar, guiaEmitir, guiaVer, guiasListar, guiaAnular]);
    this.registro.agregar(crearHerramientasDeHistorial(new Invocador(this.ejecutor)));
    this.registro.agregar(crearHerramientasDeEnlacesDePedido({ urlBase: this.config.BETTER_AUTH_URL }));
    this.consumidores.agregar(CONSUMIDORES_DE_ORDENES);
    this.fuentes.agregar([entregaVence]);
    this.trabajos.agregar(trabajoDelPedido);
    this.pedidosDelPeriodo.agregar(PEDIDOS_DEL_PERIODO);
  }
}
