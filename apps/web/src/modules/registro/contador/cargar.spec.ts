import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Yo } from '@capaz/shared';

const llamar = vi.hoisted(() => vi.fn());
vi.mock('../../../shared/api/herramientas.ts', () => ({ llamar, llamarConfirmando: vi.fn() }));

const { cargarExtras } = await import('./cargar.ts');

const bien = (datos: unknown) => ({ ok: true, datos });
const modulo = (codigo: string, alcance = 'todos') => ({ codigo, acceso: { puedeEntrar: true, alcance } });
const sinEntrar = (codigo: string, motivo: string) => ({ codigo, acceso: { puedeEntrar: false, alcance: 'todos', motivo } });
const yo = (...modulos: object[]) => ({ modulos }) as unknown as Yo;
const base = { movimientos: [{ contactoId: 'a', cuentaId: 'k', tipo: 'ingreso', montoCentimos: 100 }], deudas: [], completo: true };
const datos = base as never;
const pedido = (id: string) => ({ id, codigo: id, estado: 'confirmado', fecha: '2026-11-10', clienteId: 'b' });

/** Responde como el servidor, con los pedidos en dos páginas. */
function servidor(nombre: string, args: { cursor?: string; fecha?: string; cuentaId?: string }) {
  if (nombre === 'empresa_ver_configuracion') return bien({ razonSocial: 'X', ruc: null });
  if (nombre === 'caja_del_dia' && 'cuentaId' in args) return bien({ cuentas: [{ cuentaId: 'v', nombre: 'Vieja', saldoInicialCentimos: 50, saldoFinalCentimos: 50 }] });
  if (nombre === 'caja_del_dia') return bien({ cuentas: [{ cuentaId: 'k', nombre: 'Caja', saldoInicialCentimos: 10, saldoFinalCentimos: 110 }] });
  if (nombre === 'pedidos_listar') return bien(args.cursor ? { items: [pedido('2')], siguiente: null } : { items: [pedido('1')], siguiente: 'c' });
  if (nombre === 'deudas_listar') return bien({ items: [{ origenTipo: 'pedido', origenId: '1', estado: 'parcial', abonadoCentimos: 5, saldoCentimos: 7 }], siguiente: null });
  if (nombre === 'comprobantes_listar') return bien({ items: [{ id: 'c2', fechaEmision: '2026-11-12', serie: 'F001', numero: '2' }, { id: 'c1', fechaEmision: '2026-10-28', serie: 'F001', numero: '1' }], total: 2 });
  if (nombre === 'facturas_listar') return { ok: false, error: { codigo: 'sin_permiso', mensaje: 'Sin permiso.' } };
  return bien({ items: [{ id: 'a', documentoTipo: 'dni', documentoNumero: '1' }, { id: 'b', documentoTipo: null, documentoNumero: null }, { id: 'z', documentoTipo: 'dni', documentoNumero: '9' }], siguiente: 'mas' });
}

beforeEach(() => llamar.mockReset().mockImplementation(async (n: string, a: object) => servidor(n, a)));

describe('lo que se lee al descargar', () => {
  it('pide los comprobantes desde doce meses antes, los ordena por fecha y, para el panel, no lee saldos ni cobros', async () => {
    const e = await cargarExtras('2026-11', datos, yo(modulo('registro'), modulo('ordenes'), modulo('compras')), true);
    expect(llamar).toHaveBeenCalledWith('comprobantes_listar', { desde: '2025-11-01', incluirAnulados: true });
    expect(e.comprobantes?.map((c) => c.id)).toEqual(['c1', 'c2']);
    expect(e.saldos).toBeNull();
    expect(e.cobros).toBeNull();
    expect(llamar.mock.calls.filter(([n]) => n === 'caja_del_dia' || n === 'deudas_listar')).toHaveLength(0);
  });


  it('junta todas las páginas, los saldos y solo los documentos que hacen falta', async () => {
    const e = await cargarExtras('2026-11', datos, yo(modulo('registro'), modulo('ordenes'), modulo('compras')));
    expect(e.pedidos?.map((p) => p.id)).toEqual(['1', '2']);
    expect([...e.cobros!]).toEqual([['1', { abonadoCentimos: 5, saldoCentimos: 7 }]]);
    expect(e.fechasDePedidos?.get('2')).toBe('2026-11-10');
    expect(e.saldos).toEqual([{ cuentaId: 'k', nombre: 'Caja', inicialCentimos: 10, finalCentimos: 110 }]);
    expect([...e.documentos!]).toEqual([['a', 'DNI 1'], ['b', '']]);
    // Ya estaban todos en la primera página: no se siguen pidiendo contactos.
    expect(llamar.mock.calls.filter(([n]) => n === 'clientes_listar')).toHaveLength(1);
  });

  it('una cuenta archivada que se movió a mitad de mes también tiene su saldo', async () => {
    const conVieja = { ...base, movimientos: [...base.movimientos, { cuentaId: 'v', tipo: 'egreso', montoCentimos: 20 }] } as never;
    const e = await cargarExtras('2026-11', conVieja, yo(modulo('registro')));
    expect(e.saldos).toContainEqual({ cuentaId: 'v', nombre: 'Vieja', inicialCentimos: 50, finalCentimos: 30 });
  });

  it('si algo no se puede leer, sigue sin eso y lo dice', async () => {
    const e = await cargarExtras('2026-11', datos, yo(modulo('registro'), modulo('compras')));
    expect(e.facturas).toBeNull();
    expect(e.facturasAnuladas).toBeNull();
    expect(e.pedidos).toBeNull();
    expect(e.avisos).toEqual(['Sin las ventas: no tienes acceso a ese módulo.', 'Sin las facturas de compra: Sin permiso.']);
  });

  it('con acceso solo a lo propio, avisa que está recortado', async () => {
    const e = await cargarExtras('2026-11', datos, yo(modulo('registro', 'propios'), modulo('ordenes', 'propios')));
    expect(e.avisos).toContain('En Finanzas solo está lo tuyo.');
    expect(e.avisos).toContain('En las ventas solo está lo tuyo.');
  });

  describe('las facturas de Compras según el acceso', () => {
    const hayAvisoDeFacturas = (avisos: readonly string[]) => avisos.some((a) => a.includes('facturas'));

    it('si la empresa no tiene Compras, ni se piden ni se avisa de nada', async () => {
      const e = await cargarExtras('2026-11', datos, yo(modulo('registro'), sinEntrar('compras', 'no_contratado')));
      expect(e.facturas).toBeNull();
      expect(llamar.mock.calls.filter(([n]) => n === 'facturas_listar')).toHaveLength(0);
      expect(hayAvisoDeFacturas(e.avisos)).toBe(false);
    });

    it('si la empresa lo tiene y la persona no entra, no se piden y el aviso sigue', async () => {
      const e = await cargarExtras('2026-11', datos, yo(modulo('registro'), sinEntrar('compras', 'sin_asignar')));
      expect(llamar.mock.calls.filter(([n]) => n === 'facturas_listar')).toHaveLength(0);
      expect(e.avisos).toContain('Sin las facturas de compra: no tienes acceso a ese módulo.');
    });

    it('pide también las anuladas: las del mes no las incluyen, pero su número queda para avisar', async () => {
      const f = (id: string, comprobante: string, fecha: string, anuladoEn: string | null) => ({ id, comprobante, fecha, anuladoEn, proveedorId: 'b' });
      llamar.mockImplementation(async (n: string, a: object) => (n === 'facturas_listar' ? bien({ items: [f('f1', 'E001-1', '2026-11-05', null), f('f2', 'E001-2', '2026-09-02', '2026-11-06T10:00:00.000Z'), f('f3', 'E001-3', '2026-11-07', '2026-11-08T10:00:00.000Z')], siguiente: null }) : servidor(n, a)));
      const e = await cargarExtras('2026-11', datos, yo(modulo('registro'), modulo('compras')));
      expect(llamar).toHaveBeenCalledWith('facturas_listar', expect.objectContaining({ estado: 'todas' }));
      expect(e.facturas?.map((x) => x.id)).toEqual(['f1']);
      expect([...e.facturasAnuladas!]).toEqual([['f2', 'E001-2'], ['f3', 'E001-3']]);
    });

    it('con acceso «propios» a Compras, no dice que está recortado: las facturas se entregan de toda la empresa', async () => {
      llamar.mockImplementation(async (n: string, a: object) => (n === 'facturas_listar' ? bien({ items: [], siguiente: null }) : servidor(n, a)));
      const e = await cargarExtras('2026-11', datos, yo(modulo('registro'), modulo('compras', 'propios')));
      expect(e.facturas).toEqual([]);
      expect(hayAvisoDeFacturas(e.avisos)).toBe(false);
    });
  });
});
