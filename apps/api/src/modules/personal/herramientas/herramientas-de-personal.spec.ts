import { CONTRATOS } from '@capaz/shared';
import { describe, expect, it } from 'vitest';
import { manifiestoPersonal } from '../personal.manifest.js';
import { HERRAMIENTAS_DE_PERSONAL } from './herramientas-de-personal.js';

// De la marca `soloAdministracion` depende que un borrador de pagos (con lo que gana alguien en sus argumentos) no lo
// vea en la bandeja quien no es dueño ni administrador. Si se agrega una herramienta de pagos sin la marca, esto falla.

const SOLO_ADMINISTRACION = [
  'acuerdo_pago_fijar', 'acuerdo_pago_ver',
  'adelanto_ajustar', 'adelanto_devolucion_anular', 'adelanto_devolucion_registrar', 'adelanto_devoluciones_listar',
  'adelantos_anteriores_confirmar', 'adelantos_anteriores_ver', 'adelantos_saldar',
  'pago_personal_anular', 'pago_personal_comprobante_guardar', 'pago_personal_comprobante_ver', 'pago_personal_descartar', 'pago_personal_pagar', 'pago_personal_preparar', 'pago_personal_ver',
  'pagos_personal_listar', 'pagos_personal_pagar_varios', 'pagos_personal_periodo', 'pagos_personal_resumen',
  'personal_pendientes',
];

describe('herramientas de Personal', () => {
  it('cada una tiene contrato, es del módulo y pide un permiso del manifiesto; ninguna se repite', () => {
    const nombres = HERRAMIENTAS_DE_PERSONAL.map((h) => h.nombre);
    expect(new Set(nombres).size).toBe(nombres.length);
    for (const h of HERRAMIENTAS_DE_PERSONAL) {
      expect(h.nombre in CONTRATOS, h.nombre).toBe(true);
      expect(h.modulo).toBe('personal');
      expect(manifiestoPersonal.permisos, h.nombre).toContain(h.permiso);
    }
  });

  it('las de pagos, y solo ellas, son de administración: sus borradores no los ve nadie más', () => {
    const marcadas = HERRAMIENTAS_DE_PERSONAL.filter((h) => h.soloAdministracion).map((h) => h.nombre).sort((a, b) => a.localeCompare(b));
    expect(marcadas).toEqual([...SOLO_ADMINISTRACION].sort((a, b) => a.localeCompare(b)));
    for (const h of HERRAMIENTAS_DE_PERSONAL.filter((x) => x.permiso === 'personal:pagos')) expect(h.soloAdministracion, h.nombre).toBe(true);
  });
});
