import { describe, expect, it } from 'vitest';
import type { AccesoDeModulo, ModuloDeYo, MotivoDeAcceso, Yo } from '@capaz/shared';
import { avisoDeAccesoDenegado, itemDeModulo, menuDesdeYo, textoDeInsignia } from './menu.ts';

const acceso = (codigo: string, motivo: MotivoDeAcceso, extra: Partial<AccesoDeModulo> = {}): AccesoDeModulo => {
  const entra = ['activo', 'prueba', 'baja_solo_lectura', 'suspendido'].includes(motivo);
  return { codigo, motivo, visible: true, puedeEntrar: entra, puedeEscribir: motivo === 'activo' || motivo === 'prueba', nivel: entra ? 'completo' : null, alcance: 'todos', diasDePrueba: null, ...extra };
};

const modulo = (codigo: string, familia: ModuloDeYo['familia'], motivo: MotivoDeAcceso, extra: Partial<ModuloDeYo> = {}, ac: Partial<AccesoDeModulo> = {}): ModuloDeYo => ({
  codigo, nombre: codigo.toUpperCase(), descripcion: 'd', familia, orden: 0, acento: 'esmeralda', icono: codigo, enConstruccion: false, secciones: [], acceso: acceso(codigo, motivo, ac), ...extra,
});

const yoCon = (modulos: ModuloDeYo[], operador = false): Yo => ({
  usuario: { id: 'u', nombre: 'Ana', correo: 'a@b.pe' },
  empresa: { id: 'e', nombre: 'Imprenta', rol: 'admin' },
  empresas: [],
  puedeCrearEmpresas: false,
  modulos,
  permisos: ['miembros:ver'],
  operador,
});

describe('menuDesdeYo', () => {
  it('trae núcleo y ajustes fijos', () => {
    const m = menuDesdeYo(yoCon([]));
    expect(m.nucleo.map((i) => i.nombre)).toEqual(['Inicio', 'Bandeja', 'Clientes', 'Productos', 'Precios']);
    expect(m.nucleo.find((i) => i.clave === 'precios')).toMatchObject({ ruta: '/precios', estado: 'entra' });
    expect(m.ajustes.map((i) => i.nombre)).toEqual(['Empresa', 'Usuarios', 'Sucursales', 'Conecta', 'Automatizaciones', 'Historial']);
  });

  it('a quien no puede ver a las personas no le ofrece «Usuarios»', () => {
    const m = menuDesdeYo({ ...yoCon([]), permisos: [] });
    expect(m.ajustes.map((i) => i.nombre)).toEqual(['Empresa', 'Sucursales', 'Conecta', 'Automatizaciones', 'Historial']);
  });

  it('muestra siempre las cinco familias clásicas, aunque estén vacías, y las demás solo con módulos', () => {
    expect(menuDesdeYo(yoCon([])).familias.map((f) => f.familia)).toEqual(['ventas', 'compras', 'inventario', 'finanzas', 'personal']);
    const con = menuDesdeYo(yoCon([modulo('webhooks', 'conexiones', 'activo')]));
    expect(con.familias.map((f) => f.familia)).toEqual(['ventas', 'compras', 'inventario', 'finanzas', 'personal', 'conexiones']);
    expect(con.familias.find((f) => f.familia === 'ventas')?.items).toEqual([]);
  });

  it('ordena dentro de la familia por orden y omite lo no visible', () => {
    const oculto = modulo('x', 'ventas', 'sin_asignar', {}, { visible: false });
    const m = menuDesdeYo(yoCon([modulo('b', 'ventas', 'activo', { orden: 2 }), modulo('a', 'ventas', 'activo', { orden: 1 }), oculto]));
    expect(m.familias[0]?.items.map((i) => i.clave)).toEqual(['modulo-a', 'modulo-b']);
  });
});

describe('módulos dados de baja', () => {
  const baja = (codigo: string, ac: Partial<AccesoDeModulo> = {}) => modulo(codigo, 'ventas', 'baja_solo_lectura', {}, { visible: false, ...ac });

  it('salen de su familia y Ajustes ofrece «Dados de baja» para consultarlos', () => {
    const m = menuDesdeYo(yoCon([modulo('a', 'ventas', 'activo'), baja('crm')]));
    expect(m.familias.find((f) => f.familia === 'ventas')?.items.map((i) => i.clave)).toEqual(['modulo-a']);
    expect(m.dadosDeBaja).toEqual([expect.objectContaining({ clave: 'modulo-crm', ruta: '/m/crm', estado: 'solo_lectura' })]);
    expect(m.ajustes.at(-1)).toMatchObject({ clave: 'ajustes-dados-de-baja', ruta: '/ajustes/dados-de-baja' });
  });

  it('sin módulos que consultar (o para un member, que ya no entra) no aparece la entrada', () => {
    expect(menuDesdeYo(yoCon([])).ajustes.map((i) => i.clave)).not.toContain('ajustes-dados-de-baja');
    const m = menuDesdeYo(yoCon([baja('crm', { puedeEntrar: false, nivel: null })]));
    expect(m.dadosDeBaja).toEqual([]);
    expect(m.ajustes.map((i) => i.clave)).not.toContain('ajustes-dados-de-baja');
  });

  it('la prueba terminada sigue en su familia', () => {
    const m = menuDesdeYo(yoCon([modulo('crm', 'ventas', 'baja_solo_lectura')]));
    expect(m.familias.find((f) => f.familia === 'ventas')?.items.map((i) => i.clave)).toEqual(['modulo-crm']);
    expect(m.dadosDeBaja).toEqual([]);
  });
});

describe('entrada «Plataforma» del operador', () => {
  it('no aparece para quien no es operador', () => {
    expect(menuDesdeYo(yoCon([])).operador ?? []).toEqual([]);
  });
  it('aparece en su propio grupo, con destino /plataforma, solo si es operador', () => {
    const m = menuDesdeYo(yoCon([], true));
    expect(m.operador ?? []).toHaveLength(1);
    expect(m.operador?.[0]).toMatchObject({ clave: 'plataforma', nombre: 'Plataforma', ruta: '/plataforma', estado: 'entra' });
  });
});

describe('itemDeModulo: los seis motivos y «en construcción»', () => {
  it('activo entra', () => {
    const i = itemDeModulo(modulo('registro', 'finanzas', 'activo'));
    expect(i).toMatchObject({ estado: 'entra', ruta: '/m/registro', accion: null, etiqueta: '' });
  });
  it('prueba entra y muestra los días', () => {
    const i = itemDeModulo(modulo('crm', 'ventas', 'prueba', {}, { diasDePrueba: 5 }));
    expect(i).toMatchObject({ estado: 'prueba', ruta: '/m/crm', etiqueta: 'Prueba · 5 días' });
    expect(itemDeModulo(modulo('crm', 'ventas', 'prueba', {}, { diasDePrueba: 1 })).etiqueta).toBe('Prueba · 1 día');
  });
  it('prueba terminada, dado de baja y suspendido entran en solo lectura', () => {
    expect(itemDeModulo(modulo('a', 'ventas', 'baja_solo_lectura'))).toMatchObject({ estado: 'solo_lectura', ruta: '/m/a', etiqueta: 'Prueba terminada' });
    expect(itemDeModulo(modulo('a', 'ventas', 'baja_solo_lectura', {}, { visible: false }))).toMatchObject({ estado: 'solo_lectura', ruta: '/m/a', etiqueta: 'Dado de baja' });
    expect(itemDeModulo(modulo('a', 'ventas', 'suspendido'))).toMatchObject({ estado: 'solo_lectura', ruta: '/m/a', etiqueta: 'Suspendido' });
    expect(itemDeModulo(modulo('a', 'ventas', 'suspendido')).nota).toContain('Comunícate con Capaz');
  });
  it('dado de baja sin entrada (un member) queda bloqueado', () => {
    expect(itemDeModulo(modulo('a', 'ventas', 'baja_solo_lectura', {}, { visible: false, puedeEntrar: false, nivel: null }))).toMatchObject({ estado: 'bloqueado', ruta: null, accion: null });
  });
  it('no_contratado se bloquea con la acción «solicitar»', () => {
    expect(itemDeModulo(modulo('a', 'ventas', 'no_contratado'))).toMatchObject({ estado: 'bloqueado', ruta: null, accion: { tipo: 'solicitar', codigo: 'a' } });
  });
  it('sin_asignar se bloquea sin acción y pide acceso al administrador', () => {
    const i = itemDeModulo(modulo('a', 'ventas', 'sin_asignar'));
    expect(i).toMatchObject({ estado: 'bloqueado', ruta: null, accion: null });
    expect(i.nota).toMatch(/administrador/);
  });
  it('enConstruccion manda sobre el acceso: «Próximamente», sin acción ni ruta', () => {
    for (const motivo of ['activo', 'no_contratado', 'sin_asignar'] as const) {
      expect(itemDeModulo(modulo('a', 'ventas', motivo, { enConstruccion: true }))).toMatchObject({ estado: 'proximamente', etiqueta: 'Próximamente', ruta: null, accion: null });
    }
  });
});

describe('avisoDeAccesoDenegado', () => {
  const yo = yoCon([modulo('ok', 'ventas', 'activo'), modulo('no', 'ventas', 'no_contratado'), modulo('pronto', 'ventas', 'activo', { enConstruccion: true })]);
  it('deja pasar rutas que no son de módulo y módulos con acceso', () => {
    expect(avisoDeAccesoDenegado(yo, '/inicio')).toBeNull();
    expect(avisoDeAccesoDenegado(yo, '/m/ok/lista')).toBeNull();
  });
  it('avisa si no hay acceso, si no existe o si está en construcción', () => {
    expect(avisoDeAccesoDenegado(yo, '/m/no')).toMatch(/aún no tiene/);
    expect(avisoDeAccesoDenegado(yo, '/m/fantasma')).toMatch(/no existe/);
    expect(avisoDeAccesoDenegado(yo, '/m/pronto/x')).toMatch(/próximamente/);
  });
});

describe('textoDeInsignia', () => {
  it('vacío sin pendientes, el número, y 99+ para muchos', () => {
    expect(textoDeInsignia(0)).toBe('');
    expect(textoDeInsignia(1)).toBe('1');
    expect(textoDeInsignia(99)).toBe('99');
    expect(textoDeInsignia(100)).toBe('99+');
  });
});

describe('pantallas que aprovechan los módulos (Mostrador, Agenda, contador)', () => {
  const claves = (m: ReturnType<typeof menuDesdeYo>, familia: string) => m.familias.find((f) => f.familia === familia)?.items.map((i) => i.clave) ?? [];

  it('quien anota en Finanzas tiene las tres', () => {
    const m = menuDesdeYo(yoCon([modulo('registro', 'finanzas', 'activo'), modulo('ordenes', 'ventas', 'activo')]));
    expect(m.nucleo.map((i) => i.nombre)).toEqual(['Inicio', 'Bandeja', 'Agenda', 'Clientes', 'Productos', 'Precios']);
    expect(claves(m, 'ventas')).toEqual(['mostrador', 'modulo-ordenes']);
    expect(claves(m, 'finanzas')).toEqual(['modulo-registro', 'comprobantes', 'contador']);
  });

  it('Tributos solo sale a quien puede ver los reportes de Finanzas', () => {
    const yo = yoCon([modulo('registro', 'finanzas', 'activo')]);
    expect(claves(menuDesdeYo({ ...yo, permisos: [...yo.permisos, 'registro:reportes'] }), 'finanzas')).toEqual(['modulo-registro', 'comprobantes', 'tributos', 'contador']);
    expect(claves(menuDesdeYo({ ...yo, permisos: [] }), 'finanzas')).not.toContain('tributos');
  });

  it('en solo lectura no se vende, pero sí se descarga para el contador', () => {
    const m = menuDesdeYo(yoCon([modulo('registro', 'finanzas', 'suspendido')]));
    expect(claves(m, 'ventas')).toEqual([]);
    expect(claves(m, 'finanzas')).toContain('contador');
  });

  it('sin Finanzas no hay Mostrador ni contador; la Agenda sale si hay pedidos', () => {
    const m = menuDesdeYo(yoCon([modulo('ordenes', 'ventas', 'activo')]));
    expect(claves(m, 'ventas')).toEqual(['modulo-ordenes']);
    expect(m.nucleo.map((i) => i.clave)).toContain('agenda');
  });
});
