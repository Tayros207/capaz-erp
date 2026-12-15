import { describe, expect, it } from 'vitest';
import type { EtapaDePedidoDto, PedidoDeListaDto } from '@capaz/shared';
import {
  SIN_FILTROS, SIN_RESPONSABLE, columnasDeProduccion, destinosDeMovimiento, equipoConMigo, etiquetaDeDestino, esEntregadoReciente, etapaDelPedido, etapasDelTablero, filtrarPedidos, hayFiltros,
  nombreDeResponsable, opcionesDeResponsable, pedidoMovido, plazoDeTarjeta, puedeMoverAEtapa,
} from './logica-produccion.ts';

const ZONA = 'America/Lima';
const HOY = '2026-12-15';

const etapa = (id: string, nombre: string, estado: EtapaDePedidoDto['estado'], posicion: number, activa = true): EtapaDePedidoDto => ({ id, nombre, estado, posicion, activa });
const ETAPAS: EtapaDePedidoDto[] = [
  etapa('e-ent', 'Entregado', 'entregado', 0),
  etapa('e-lis', 'Listo para entregar', 'listo', 0),
  etapa('e-imp', 'Impresión', 'en_proceso', 1),
  etapa('e-dis', 'Diseño', 'en_proceso', 0),
  etapa('e-aca', 'Acabado', 'en_proceso', 2),
  etapa('e-vieja', 'Vieja', 'en_proceso', 3, false),
  etapa('e-con', 'Por empezar', 'confirmado', 0),
];

const pedido = (extra: Partial<PedidoDeListaDto> = {}): PedidoDeListaDto => ({
  id: 'p1', codigo: 'PED-0001', numero: 1, serie: 'PED', anio: 2026, clienteId: 'c1', clienteNombre: 'Imprenta Sol', estado: 'en_proceso', version: 1, fecha: '2026-12-01',
  entregaEl: null, atrasado: false, responsableId: null, etapaId: 'e-dis', etapaNombre: 'Diseño', igvPorcentaje: 18, subtotalCentimos: 10_000, igvCentimos: 1_800, totalCentimos: 11_800,
  notas: null, sucursalId: null, origenTipo: null, origenId: null, confirmadoEn: null, entregadoEn: null, canceladoEn: null, motivoCancelacion: null, lineas: 1, creadoPor: 'u1',
  creadoEn: '2026-12-01T10:00:00.000Z', actualizadoEn: '2026-12-01T10:00:00.000Z', trabajo: null, ...extra,
});

describe('etapas del tablero', () => {
  it('ordena por estado y por lugar, sin las archivadas', () => {
    expect(etapasDelTablero(ETAPAS).map((e) => e.nombre)).toEqual(['Por empezar', 'Diseño', 'Impresión', 'Acabado', 'Listo para entregar', 'Entregado']);
  });
  it('un pedido sin etapa o con una que ya no es suya cae en la primera de su estado', () => {
    const activas = etapasDelTablero(ETAPAS);
    expect(etapaDelPedido({ estado: 'en_proceso', etapaId: null }, activas)?.id).toBe('e-dis');
    expect(etapaDelPedido({ estado: 'en_proceso', etapaId: 'e-vieja' }, activas)?.id).toBe('e-dis');
    expect(etapaDelPedido({ estado: 'en_proceso', etapaId: 'e-lis' }, activas)?.id).toBe('e-dis');
    expect(etapaDelPedido({ estado: 'en_proceso', etapaId: 'e-aca' }, activas)?.id).toBe('e-aca');
    expect(etapaDelPedido({ estado: 'borrador', etapaId: null }, activas)).toBeNull();
    expect(etapaDelPedido({ estado: 'cancelado', etapaId: null }, activas)).toBeNull();
  });
});

describe('entregados recientes', () => {
  it('cuenta el día de la entrega en la zona de la empresa (23:30 en Lima ya es de otro día en UTC)', () => {
    // 2026-12-09T04:30Z es el 8 de diciembre a las 23:30 en Lima: hoy 15 menos 7 = 8, entra.
    expect(esEntregadoReciente({ entregadoEn: '2026-12-09T04:30:00.000Z', entregaEl: null }, HOY, ZONA)).toBe(true);
    // 2026-12-08T04:30Z es el 7 a las 23:30 en Lima: se pasó un día.
    expect(esEntregadoReciente({ entregadoEn: '2026-12-08T04:30:00.000Z', entregaEl: null }, HOY, ZONA)).toBe(false);
  });
  it('sin hora de entrega usa la fecha prometida; sin ninguna no se muestra', () => {
    expect(esEntregadoReciente({ entregadoEn: null, entregaEl: '2026-12-12' }, HOY, ZONA)).toBe(true);
    expect(esEntregadoReciente({ entregadoEn: null, entregaEl: '2026-11-12' }, HOY, ZONA)).toBe(false);
    expect(esEntregadoReciente({ entregadoEn: null, entregaEl: null }, HOY, ZONA)).toBe(false);
  });
});

describe('filtros', () => {
  const lista = [
    pedido({ id: 'a', clienteNombre: 'Ñandú Gráfica', codigo: 'PED-0010', responsableId: 'u1', entregaEl: '2026-12-10' }),
    pedido({ id: 'b', clienteNombre: 'Librería Luz', codigo: 'PED-0011', responsableId: 'u2', entregaEl: HOY }),
    pedido({ id: 'c', clienteNombre: 'Luz del Sur', codigo: 'PED-0012', responsableId: null, entregaEl: '2026-12-20' }),
    pedido({ id: 'd', clienteNombre: 'Sin fecha SAC', codigo: 'PED-0013', responsableId: 'u1', entregaEl: null }),
    pedido({ id: 'e', clienteNombre: 'Ya entregado', codigo: 'PED-0014', estado: 'entregado', entregaEl: '2026-12-01' }),
  ];
  const ids = (f: Partial<typeof SIN_FILTROS>) => filtrarPedidos(lista, { ...SIN_FILTROS, ...f }, HOY).map((p) => p.id);
  it('sin filtros deja todo', () => {
    expect(ids({})).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(hayFiltros(SIN_FILTROS)).toBe(false);
  });
  it('por responsable: una persona o ninguna', () => {
    expect(ids({ responsableId: 'u1' })).toEqual(['a', 'd']);
    expect(ids({ responsableId: SIN_RESPONSABLE })).toEqual(['c', 'e']);
    expect(hayFiltros({ ...SIN_FILTROS, responsableId: 'u1' })).toBe(true);
  });
  it('por cliente o código, sin importar tildes ni mayúsculas', () => {
    expect(ids({ cliente: 'nandu' })).toEqual(['a']);
    expect(ids({ cliente: 'LUZ' })).toEqual(['b', 'c']);
    expect(ids({ cliente: 'ped-0013' })).toEqual(['d']);
  });
  it('por fecha de entrega: un entregado no cuenta como atrasado', () => {
    expect(ids({ fecha: 'atrasadas' })).toEqual(['a']);
    expect(ids({ fecha: 'hoy' })).toEqual(['b']);
    expect(ids({ fecha: 'semana' })).toEqual(['b', 'c']);
    expect(ids({ fecha: 'sin_fecha' })).toEqual(['d']);
  });
});

describe('columnas de producción', () => {
  const columnas = (pedidos: PedidoDeListaDto[], filtros = SIN_FILTROS) => columnasDeProduccion(ETAPAS, pedidos, { hoy: HOY, zona: ZONA, filtros });
  it('arma una columna por etapa activa con su estado como grupo', () => {
    const c = columnas([]);
    expect(c.map((x) => x.titulo)).toEqual(['Por empezar', 'Diseño', 'Impresión', 'Acabado', 'Listo para entregar', 'Entregado']);
    expect(c.map((x) => x.grupo)).toEqual(['Confirmado', 'En proceso', 'En proceso', 'En proceso', 'Listo', 'Entregado']);
  });
  it('reparte por etapa, lo más urgente arriba, y suma el total de cada columna', () => {
    const c = columnas([
      pedido({ id: 'tarde', etapaId: 'e-imp', entregaEl: '2026-12-30' }),
      pedido({ id: 'ya', etapaId: 'e-imp', entregaEl: '2026-12-16', totalCentimos: 5_000 }),
      pedido({ id: 'sinfecha', etapaId: 'e-imp', entregaEl: null }),
    ]);
    const imp = c.find((x) => x.id === 'e-imp')!;
    expect(imp.filas.map((p) => p.id)).toEqual(['ya', 'tarde', 'sinfecha']);
    expect(imp.resumen).toBe('S/ 286.00');
  });
  it('un pedido sin etapa aparece en la primera de su estado y los borradores o cancelados no aparecen', () => {
    const c = columnas([pedido({ id: 'x', etapaId: null }), pedido({ id: 'b', estado: 'borrador', etapaId: null }), pedido({ id: 'k', estado: 'cancelado', etapaId: null }), pedido({ id: 'y', estado: 'confirmado', etapaId: null })]);
    expect(c.find((x) => x.id === 'e-dis')!.filas.map((p) => p.id)).toEqual(['x']);
    expect(c.find((x) => x.id === 'e-con')!.filas.map((p) => p.id)).toEqual(['y']);
    expect(c.flatMap((x) => x.filas)).toHaveLength(2);
  });
  it('«Entregado» solo trae lo reciente, lo último primero', () => {
    const c = columnas([
      pedido({ id: 'viejo', estado: 'entregado', etapaId: 'e-ent', entregadoEn: '2026-11-01T15:00:00.000Z' }),
      pedido({ id: 'ayer', estado: 'entregado', etapaId: 'e-ent', entregadoEn: '2026-12-14T15:00:00.000Z' }),
      pedido({ id: 'hoy', estado: 'entregado', etapaId: 'e-ent', entregadoEn: '2026-12-15T15:00:00.000Z' }),
    ]);
    expect(c.find((x) => x.id === 'e-ent')!.filas.map((p) => p.id)).toEqual(['hoy', 'ayer']);
  });
  it('aplica los filtros a las columnas', () => {
    const c = columnas([pedido({ id: 'a', responsableId: 'u1' }), pedido({ id: 'b', responsableId: 'u2' })], { ...SIN_FILTROS, responsableId: 'u2' });
    expect(c.flatMap((x) => x.filas.map((p) => p.id))).toEqual(['b']);
  });
});

describe('mover un pedido', () => {
  const ids = (p: Parameters<typeof destinosDeMovimiento>[0]) => destinosDeMovimiento(p, ETAPAS).map((e) => e.id);
  it('dentro de su estado puede ir a cualquier otra etapa y, entre estados, solo a los que el pedido admite', () => {
    expect(ids({ estado: 'en_proceso', etapaId: 'e-dis' })).toEqual(['e-con', 'e-imp', 'e-aca', 'e-lis', 'e-ent']);
    expect(ids({ estado: 'confirmado', etapaId: null })).toEqual(['e-dis', 'e-imp', 'e-aca', 'e-lis', 'e-ent']);
    // De «listo» solo se retrocede un paso (a en proceso) o se entrega: no se vuelve a «confirmado».
    expect(ids({ estado: 'listo', etapaId: null })).toEqual(['e-dis', 'e-imp', 'e-aca', 'e-ent']);
  });
  it('un entregado, un borrador o un cancelado no se mueven', () => {
    for (const estado of ['entregado', 'borrador', 'cancelado'] as const) expect(ids({ estado, etapaId: null })).toEqual([]);
  });
  it('dice si una etapa concreta es destino', () => {
    expect(puedeMoverAEtapa({ estado: 'en_proceso', etapaId: 'e-dis' }, 'e-imp', ETAPAS)).toBe(true);
    expect(puedeMoverAEtapa({ estado: 'en_proceso', etapaId: 'e-dis' }, 'e-dis', ETAPAS)).toBe(false);
    expect(puedeMoverAEtapa({ estado: 'en_proceso', etapaId: 'e-dis' }, 'e-vieja', ETAPAS)).toBe(false);
  });
  it('rotula el destino con su estado solo cuando es de otro estado y no se llama igual', () => {
    expect(etiquetaDeDestino(ETAPAS[2]!, 'en_proceso')).toBe('Impresión');
    expect(etiquetaDeDestino(ETAPAS[1]!, 'en_proceso')).toBe('Listo para entregar (Listo)');
    expect(etiquetaDeDestino(ETAPAS[0]!, 'listo')).toBe('Entregado');
  });
  it('pinta el pedido en su etapa nueva antes de que conteste el servidor', () => {
    const m = pedidoMovido(pedido({ entregaEl: '2026-12-01', atrasado: true }), ETAPAS[1]!, '2026-12-15T10:00:00.000Z');
    expect(m).toMatchObject({ estado: 'listo', etapaId: 'e-lis', etapaNombre: 'Listo para entregar', atrasado: true, entregadoEn: null });
    const e = pedidoMovido(pedido({ atrasado: true }), ETAPAS[0]!, '2026-12-15T10:00:00.000Z');
    expect(e).toMatchObject({ estado: 'entregado', etapaId: 'e-ent', atrasado: false, entregadoEn: '2026-12-15T10:00:00.000Z' });
  });
});

describe('plazo en la tarjeta', () => {
  it('en uno abierto es la cuenta regresiva; en uno entregado, el día que salió', () => {
    expect(plazoDeTarjeta({ estado: 'en_proceso', entregaEl: '2026-12-14', entregadoEn: null }, HOY, ZONA)).toEqual({ texto: 'Atrasado 1 día', tono: 'peligro' });
    expect(plazoDeTarjeta({ estado: 'entregado', entregaEl: '2026-12-01', entregadoEn: '2026-12-14T15:00:00.000Z' }, HOY, ZONA)).toEqual({ texto: 'Entregado el 14/12/2026', tono: 'neutro' });
    expect(plazoDeTarjeta({ estado: 'entregado', entregaEl: null, entregadoEn: null }, HOY, ZONA).texto).toBe('Entregado');
  });
});

describe('responsables', () => {
  const equipo = equipoConMigo([{ id: 'u2', nombre: 'Rosa' }, { id: 'u3', nombre: 'Ana' }], { id: 'u1', nombre: 'Luis' });
  it('suma a la propia persona si no figura entre los miembros', () => {
    expect(equipo.map((m) => m.id)).toEqual(['u1', 'u2', 'u3']);
    expect(equipoConMigo([{ id: 'u1', nombre: 'Luis' }], { id: 'u1', nombre: 'Luis' })).toHaveLength(1);
    expect(equipoConMigo([], null)).toEqual([]);
  });
  it('da el nombre o nada', () => {
    expect(nombreDeResponsable('u2', equipo)).toBe('Rosa');
    expect(nombreDeResponsable('zz', equipo)).toBeNull();
    expect(nombreDeResponsable(null, equipo)).toBeNull();
  });
  it('ofrece todos, sin responsable y cada persona con la propia primero', () => {
    expect(opcionesDeResponsable(equipo, 'u1').map((o) => o.texto)).toEqual(['Todos', 'Sin responsable', 'Luis (yo)', 'Ana', 'Rosa']);
  });
});
