import { describe, expect, it } from 'vitest';
import type { AccesoDeModulo, ModuloDeYo, MotivoDeAcceso, Yo } from '@capaz/shared';
import { destinosDeLaBarra } from './barra-logica.ts';
import { menuDesdeYo } from './menu.ts';

const modulo = (codigo: string, familia: ModuloDeYo['familia'], acceso: Partial<AccesoDeModulo> = {}): ModuloDeYo => {
  const motivo: MotivoDeAcceso = acceso.motivo ?? 'activo';
  const entra = motivo === 'activo' || motivo === 'prueba' || motivo === 'suspendido';
  return {
    codigo, nombre: codigo, descripcion: 'd', familia, orden: 0, acento: 'gris', icono: codigo, enConstruccion: false, secciones: [],
    acceso: { codigo, motivo, visible: true, puedeEntrar: entra, puedeEscribir: motivo === 'activo' || motivo === 'prueba', nivel: entra ? 'completo' : null, alcance: 'todos', diasDePrueba: null, ...acceso },
  };
};

const yo = (rol: string, modulos: ModuloDeYo[]): Yo => ({
  usuario: { id: 'u', nombre: 'Ana', correo: 'a@b.pe' }, empresa: { id: 'e', nombre: 'Imprenta', rol }, empresas: [], puedeCrearEmpresas: false, modulos, permisos: [], operador: false,
});

const barra = (y: Yo) => destinosDeLaBarra(menuDesdeYo(y), y).map((i) => i.clave);

const DINERO = modulo('registro', 'finanzas');
const PEDIDOS = modulo('ordenes', 'ventas');
const PRODUCCION = modulo('produccion', 'produccion');

describe('destinosDeLaBarra', () => {
  it.each(['owner', 'admin'])('quien dirige (%s) lleva Bandeja, Pedidos y Dinero', (rol) => {
    expect(barra(yo(rol, [DINERO, PEDIDOS, PRODUCCION]))).toEqual(['inicio', 'bandeja', 'modulo-ordenes', 'modulo-registro']);
  });

  it('un miembro que anota dinero atiende el mostrador', () => {
    expect(barra(yo('member', [DINERO, PEDIDOS]))).toEqual(['inicio', 'mostrador', 'modulo-ordenes', 'clientes']);
  });

  it('un miembro sin dinero trabaja en el taller', () => {
    expect(barra(yo('member', [PEDIDOS, PRODUCCION]))).toEqual(['inicio', 'modulo-ordenes', 'modulo-produccion', 'agenda']);
  });

  it('un miembro que lleva el CRM y no anota dinero vende', () => {
    expect(barra(yo('member', [PEDIDOS, modulo('crm', 'ventas')]))).toEqual(['inicio', 'modulo-ordenes', 'modulo-crm', 'clientes']);
  });

  it('en un taller sin Producción entra el Inventario', () => {
    expect(barra(yo('member', [PEDIDOS, modulo('insumos', 'inventario')]))).toEqual(['inicio', 'modulo-ordenes', 'agenda', 'modulo-insumos']);
  });

  it('completa con lo que sí puede abrir cuando falta alguno de los suyos', () => {
    expect(barra(yo('member', [PEDIDOS]))).toEqual(['inicio', 'modulo-ordenes', 'agenda', 'bandeja']);
    expect(barra(yo('owner', [modulo('cotizador', 'ventas')]))).toEqual(['inicio', 'bandeja', 'modulo-cotizador', 'clientes']);
    expect(barra(yo('member', []))).toEqual(['inicio', 'bandeja', 'clientes', 'productos']);
  });

  it('no ofrece un módulo sin acceso', () => {
    const sinAsignar = modulo('registro', 'finanzas', { motivo: 'sin_asignar', puedeEntrar: false });
    expect(barra(yo('member', [sinAsignar, PEDIDOS]))).not.toContain('modulo-registro');
  });

  it('lo del puesto no cambia de sitio aunque quede en solo consulta', () => {
    const suspendida = modulo('produccion', 'produccion', { motivo: 'suspendido', puedeEscribir: false });
    expect(barra(yo('member', [PEDIDOS, suspendida]))).toEqual(['inicio', 'modulo-ordenes', 'modulo-produccion', 'agenda']);
  });

  it('como relleno, uno de solo consulta cede el sitio a lo que sí se puede usar', () => {
    const suspendida = modulo('compras', 'compras', { motivo: 'suspendido', puedeEscribir: false });
    expect(barra(yo('member', [PEDIDOS, suspendida]))).toEqual(['inicio', 'modulo-ordenes', 'agenda', 'bandeja']);
  });
});
