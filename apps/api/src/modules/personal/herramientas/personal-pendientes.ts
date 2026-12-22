import { exito } from '@capaz/shared';
import { hoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { tarjetaDePagos } from '../domain/pendientes-de-pago.js';
import { MODULO } from './comunes.js';
import { sinAccesoAPagos } from './pagos-comunes.js';
import { armarPantalla } from './pagos-lectura.js';

/** El aviso de día de pago. Quien no administra los pagos no recibe nada (ni un rechazo que ensucie su panel). */
export const personalPendientes = definirHerramienta('personal_pendientes', {
  modulo: MODULO,
  soloAdministracion: true,
  permiso: 'personal:pagos',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Pendientes de personal (Mi día)',
    paraQueSirve: 'Avisa cuando toca pagar al personal: si hay pagos atrasados o si el período termina hoy o mañana. Una sola tarjeta con cuántas personas y cuánto, sin nombres.',
    cuandoUsarla: 'La usa el panel «Mi día»; el detalle está en Personal › Pagos.',
    campos: [{ nombre: 'fecha', queSeAnota: 'El día que se toma como hoy (AAAA-MM-DD); por defecto, hoy.', ejemplo: '2026-12-19' }],
    ejemploTecleado: 'toca pagar al personal hoy',
    ejemploHablado: 'tengo que pagarle a alguien hoy',
    erroresComunes: ['Quien no es dueño ni administrador no ve este aviso.'],
    relacionadas: ['pagos_personal_periodo', 'pagos_personal_pagar_varios'],
  },
  auditar: (_a, d) => ({ ...(d && { resumen: { tarjetas: d.tarjetas.length } }) }),
  async ejecutar(args, ctx, tx) {
    const dia = args.fecha ?? (await hoyDeLaEmpresa(tx)).dia;
    if (sinAccesoAPagos(ctx)) return exito({ fecha: dia, tarjetas: [], anotaciones: [], total: 0 });
    const pantalla = await armarPantalla(tx, ctx, dia);
    const tarjeta = tarjetaDePagos(
      pantalla.filas.map((f) => ({ situacion: f.situacion, periodoHasta: f.periodo?.hasta ?? null, porPagarCentimos: f.pago?.aPagarCentimos ?? f.propuesta?.aPagarCentimos ?? 0 })),
      dia,
    );
    return exito({ fecha: dia, tarjetas: tarjeta ? [tarjeta] : [], anotaciones: [], total: tarjeta ? 1 : 0 });
  },
});
