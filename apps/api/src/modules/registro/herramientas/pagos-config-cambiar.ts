import { exito, rechazo, type CambiarConfigDePagosArgs } from '@capaz/shared';
import { hashCanonico } from '../../../core/herramientas/confirmacion.js';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { formatearMonto, validarLimites, type LimitesDePago } from '../domain/pagos-limites.js';
import { bloquearConfig, guardarConfig, leerConfig, type ConfigDePagos } from '../repositories/pagos-config.repository.js';
import { anotarEvento } from '../repositories/pagos-eventos.repository.js';
import { MODULO } from './comun.js';
import { rechazoDePago } from './pagos-comun.js';
import { aConfigDePagosDto } from './pagos-mapeo.js';

// Cambiar los límites de los pagos y el modo de un solo usuario (D6, D7). Es una acción crítica: pide confirmación y motivo, y
// todo cambio queda en el historial con el antes y el después (también subir un límite). Activar el modo de un solo usuario
// exige además la confirmación explícita `confirmaModoDeUnSoloUsuario`. Vale siempre para quien tenga `registro:pagos_configurar`.

type Args = CambiarConfigDePagosArgs;

/** Los límites de esa moneda con los cambios aplicados. */
const limitesNuevos = (c: ConfigDePagos, a: Args): LimitesDePago => ({
  maxPorPagoCentimos: a.maxPorPagoCentimos ?? c.limites[a.moneda ?? 'PEN'].maxPorPagoCentimos,
  maxPorDiaCentimos: a.maxPorDiaCentimos ?? c.limites[a.moneda ?? 'PEN'].maxPorDiaCentimos,
  segundaAprobacionDesdeCentimos: a.segundaAprobacionDesdeCentimos ?? c.limites[a.moneda ?? 'PEN'].segundaAprobacionDesdeCentimos,
});

/** Lo que de verdad cambia, como `{ campo: [antes, después] }`. Vacío si todo ya estaba así. */
function diferencias(c: ConfigDePagos, a: Args): Record<string, [unknown, unknown]> {
  const d: Record<string, [unknown, unknown]> = {};
  if (a.moneda) {
    const antes = c.limites[a.moneda];
    const despues = limitesNuevos(c, a);
    for (const k of ['maxPorPagoCentimos', 'maxPorDiaCentimos', 'segundaAprobacionDesdeCentimos'] as const) if (antes[k] !== despues[k]) d[`${a.moneda}.${k}`] = [antes[k], despues[k]];
  }
  if (a.unSoloUsuario !== undefined && a.unSoloUsuario !== c.unSoloUsuario) d.unSoloUsuario = [c.unSoloUsuario, a.unSoloUsuario];
  if (a.horarios !== undefined && (a.horarios || null) !== c.horarios) d.horarios = [c.horarios, a.horarios || null];
  return d;
}

const descripcion = (d: Record<string, [unknown, unknown]>, moneda: 'PEN' | 'USD'): string =>
  Object.entries(d)
    .map(([campo, [antes, despues]]) => {
      if (campo === 'unSoloUsuario') return despues ? 'activarás el modo de un solo usuario (quien programa un pago podrá aprobarlo y no se pedirá segunda aprobación; los máximos por pago y por día siguen)' : 'desactivarás el modo de un solo usuario';
      if (campo === 'horarios') return `cambiarás los horarios de pago a «${String(despues ?? '')}»`;
      const nombre = campo.endsWith('maxPorPagoCentimos') ? 'el máximo por pago' : campo.endsWith('maxPorDiaCentimos') ? 'el máximo por día' : 'la segunda aprobación desde';
      return `${nombre} (${moneda}) pasará de ${formatearMonto(moneda, antes as number)} a ${formatearMonto(moneda, despues as number)}`;
    })
    .join('; ');

export const pagosConfigCambiar = definirHerramienta('pagos_config_cambiar', {
  modulo: MODULO,
  permiso: 'registro:pagos_configurar',
  criticidad: 'critica',
  ayuda: {
    titulo: 'Cambiar los límites de los pagos',
    paraQueSirve: 'Cambia, por moneda, el máximo por pago, el máximo por día y desde qué monto se pide una segunda aprobación; también activa o desactiva el modo de un solo usuario y los horarios de pago. Todo cambio queda en el historial con el antes y el después. Siempre pide motivo y confirmación.',
    cuandoUsarla: 'Cuando la empresa necesita pagar montos mayores a los iniciales, o cuando una sola persona maneja los pagos (modo de un solo usuario). El modo de un solo usuario no quita el máximo por pago ni por día.',
    campos: [
      { nombre: 'moneda', queSeAnota: 'PEN o USD: la moneda cuyos límites cambian (obligatoria si hay límites).', ejemplo: 'PEN' },
      { nombre: 'maxPorPagoCentimos', queSeAnota: 'Nuevo máximo por pago, en céntimos (opcional).', ejemplo: '200000' },
      { nombre: 'maxPorDiaCentimos', queSeAnota: 'Nuevo máximo por día, en céntimos (opcional).', ejemplo: '600000' },
      { nombre: 'segundaAprobacionDesdeCentimos', queSeAnota: 'Desde qué monto hacen falta dos aprobadores, en céntimos (opcional).', ejemplo: '100000' },
      { nombre: 'unSoloUsuario', queSeAnota: 'true para activar el modo de un solo usuario, false para quitarlo (opcional). Exige confirmaModoDeUnSoloUsuario: true.', ejemplo: 'true' },
      { nombre: 'confirmaModoDeUnSoloUsuario', queSeAnota: 'true: confirma de forma explícita que cambias el modo de un solo usuario.', ejemplo: 'true' },
      { nombre: 'horarios', queSeAnota: 'Texto libre con los momentos fijos de pago (opcional).', ejemplo: 'Martes y viernes a las 11 a. m.' },
      { nombre: 'motivo', queSeAnota: 'Por qué se cambia (obligatorio).', ejemplo: 'Somos una sola persona en administración' },
    ],
    ejemploTecleado: 'subir el máximo por pago en soles a S/ 2 000 porque compramos papel en volumen',
    ejemploHablado: 'activa el modo de un solo usuario en pagos, solo yo administro',
    erroresComunes: ['Falta el motivo.', 'El máximo por día no puede ser menor que el máximo por pago.', 'Para el modo de un solo usuario hay que confirmar con confirmaModoDeUnSoloUsuario: true.', 'Esa configuración ya está así.'],
    relacionadas: ['pagos_config_ver', 'pagos_aprobar'],
  },
  auditar: (a) => ({ entidadTipo: 'config_de_pagos', resumen: { moneda: a.moneda ?? null, modo: a.unSoloUsuario ?? null } }),
  async resumir(a, ctx, tx) {
    const config = await leerConfig(tx, ctx);
    const d = diferencias(config, a);
    if (Object.keys(d).length === 0) return { ok: false, error: rechazo('conflicto', 'Esa configuración ya está así: no hay nada que cambiar.').error };
    const validez = validarLimites(limitesNuevos(config, a));
    if (!validez.ok) return { ok: false, error: { codigo: validez.codigo, mensaje: validez.mensaje } };
    return { ok: true, resumen: { resumen: `Cambiarás la configuración de pagos: ${descripcion(d, a.moneda ?? 'PEN')}. Motivo: ${a.motivo}. Queda en el historial.`, huella: hashCanonico({ d, motivo: a.motivo }) } };
  },
  async ejecutar(a, ctx, tx) {
    const config = await bloquearConfig(tx, ctx);
    const d = diferencias(config, a);
    if (Object.keys(d).length === 0) return rechazo('conflicto', 'Esa configuración ya está así: no hay nada que cambiar.');
    const validez = validarLimites(limitesNuevos(config, a));
    if (!validez.ok) return rechazoDePago(validez);
    await guardarConfig(tx, ctx, {
      moneda: a.moneda,
      limites: a.moneda ? limitesNuevos(config, a) : undefined,
      unSoloUsuario: a.unSoloUsuario,
      horarios: a.horarios === undefined ? undefined : a.horarios || null,
    });
    await anotarEvento(tx, ctx, { entidad: 'config', accion: 'config_cambiada', motivo: a.motivo, datos: { cambios: d, moneda: a.moneda ?? null } });
    return exito(aConfigDePagosDto(await leerConfig(tx, ctx)));
  },
});
