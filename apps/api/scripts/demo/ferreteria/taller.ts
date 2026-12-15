// Taller de la ferretería (módulo Producción: corte, dobladura, preparación) y su personal.
import { dniFicticio, nombreDePersona, telefonoFicticio } from '../azar.ts';
import { caso, centimos, en, hace, intentar, listar, repetir, resolverBandeja, tramo, type Ctx } from './base.ts';

const TRABAJOS = ['Corte y dobladura de estribos 3/8"', 'Preparación de color de pintura', 'Corte de tubería a medida', 'Armado de columnas de fierro', 'Corte de melamina', 'Roscado de tubo galvanizado', 'Corte de vidrio templado'];
const MAQUINAS = [
  { caso: 'Máquina al día', nombre: 'Cizalla de fierro', cadaDias: 90, desdeEl: 400, mantenimiento: 10 },
  { caso: 'Máquina con mantenimiento próximo', nombre: 'Dobladora de estribos', cadaDias: 30, desdeEl: 300, mantenimiento: 27 },
  { caso: 'Máquina con mantenimiento vencido', nombre: 'Tronzadora de 14 pulgadas', cadaDias: 30, desdeEl: 200, mantenimiento: 75 },
  { caso: 'Máquina sin plan', nombre: 'Tintométrica de pinturas', cadaDias: null, desdeEl: 100, mantenimiento: null },
  { caso: 'Máquina parada', nombre: 'Roscadora de tubos', cadaDias: 60, desdeEl: 500, mantenimiento: 45, parada: true },
] as const;
const CUPOS = [['pendiente', 8], ['en_maquina', 6], ['listo', 6], ['entregado', 9], ['pagado', 4], ['anulada_devuelta', 2], ['anulada_retenida', 2], ['atrasada', 3]] as const;

async function maquinas(c: Ctx): Promise<void> {
  if ((await listar(c, 'produccion_maquinas_listar')).length > 0) return;
  for (const m of MAQUINAS) {
    await intentar(c, async () => {
      const creada = await c.s.herramienta('produccion_maquina_crear', { nombre: m.nombre, cadaDias: m.cadaDias, desdeEl: hace(m.desdeEl) });
      if (m.mantenimiento) await c.s.herramienta('produccion_mantenimiento_anotar', { maquinaId: creada.id, queSeHizo: 'Engrase y cambio de cuchillas', fecha: hace(m.mantenimiento), costoCentimos: centimos(c.az.int(40, 300)), quien: 'Técnico externo' });
      if ('parada' in m) await c.s.herramienta('produccion_maquina_parar', { id: creada.id, motivo: 'Motor quemado; esperando repuesto', desde: hace(4) });
      caso(c, m.caso, m.nombre);
    });
  }
}

async function unaOrden(c: Ctx, i: number): Promise<void> {
  const tipo = tramo(i, CUPOS);
  const lineas = Array.from({ length: c.az.int(1, 3) }, () => ({ descripcion: c.az.pick(TRABAJOS), unidad: 'unidad', cantidadMilesimas: c.az.int(1, 30) * 1000, precioUnitarioMilesimas: c.az.int(3, 90) * 1000 }));
  const total = lineas.reduce((s, l) => s + Math.round((l.cantidadMilesimas * l.precioUnitarioMilesimas) / 10_000), 0);
  const adelanto = tipo === 'pagado' || (tipo === 'entregado' && i % 3 === 0) ? total : tipo.startsWith('anulada') || i % 2 === 0 ? Math.round(total / 200) * 100 : 0;
  const dias = tipo === 'pendiente' ? c.az.int(0, 4) : c.az.int(6, 80);
  const o = await c.s.herramienta('produccion_orden_crear', {
    clienteId: c.az.pick(c.clientes).id,
    lineas,
    adelantoCentimos: Math.min(adelanto, total),
    fecha: hace(dias),
    entregaEl: tipo === 'atrasada' ? hace(c.az.int(1, 4)) : tipo === 'pendiente' ? en(c.az.int(1, 8)) : hace(Math.max(0, dias - 4)),
  });
  const estado = (e: string) => c.s.herramienta('produccion_orden_estado', { id: o.id, estado: e });
  if (tipo === 'en_maquina' || tipo === 'atrasada') await estado('en_maquina');
  if (tipo === 'listo') await estado('listo');
  if (tipo === 'entregado' || tipo === 'pagado') await estado('entregado');
  if (tipo.startsWith('anulada')) await c.s.herramienta('produccion_orden_anular', { id: o.id, motivo: 'El cliente canceló el trabajo', destinoAdelanto: tipo === 'anulada_devuelta' ? 'devuelto' : 'retenido' });
  if (tipo === 'entregado' && i % 2 === 0 && adelanto < total) await intentar(c, () => c.s.herramienta('produccion_orden_cobrar', { id: o.id }));
  caso(c, `Orden de taller ${tipo.replace('_', ' ')}`, o.codigo);
}

export async function sembrarProduccion(c: Ctx): Promise<void> {
  if (!c.modulos.has('produccion') || c.clientes.length === 0) return;
  await maquinas(c);
  const hay = await listar(c, 'produccion_ordenes_listar', { estado: 'todas' });
  await repetir(c, 'órdenes de taller', hay.length, 100, (i) => unaOrden(c, i));
}

async function colaborador(c: Ctx, i: number): Promise<void> {
  const cargo = c.az.pick(['Vendedor de mostrador', 'Jefe de almacén', 'Chofer', 'Cajero', 'Ayudante de carga', 'Operario de taller']);
  const col = await c.s.herramienta('colaborador_crear', {
    nombre: nombreDePersona(c.az),
    documentoTipo: 'dni',
    documentoNumero: dniFicticio(c.az),
    telefono: i % 7 === 0 ? null : telefonoFicticio(c.az),
    cargo,
    fechaIngreso: hace(i % 10 === 0 ? c.az.int(1, 20) : c.az.int(200, 1500)),
    sucursalId: c.sucursales[i % c.sucursales.length]?.id ?? null,
  });
  const tipo = (['indeterminado', 'plazo_fijo', 'locacion', 'practicas'] as const)[i % 4]!;
  const contrato = await c.s.herramienta('contrato_crear', { colaboradorId: col.id, tipo, inicio: hace(180), ...(tipo === 'indeterminado' ? {} : { fin: en(i % 8 === 1 ? 10 : 200) }), remuneracionMensualCentimos: centimos(c.az.int(1100, 3200)), jornadaHorasSemana: tipo === 'practicas' ? 30 : 48 });
  caso(c, `Contrato ${tipo.replace('_', ' ')}`, col.nombre);
  if (i % 11 === 3) await c.s.herramienta('contrato_terminar', { id: contrato.id, fecha: hace(15), motivo: 'Renuncia voluntaria' }), caso(c, 'Contrato terminado', col.nombre);
}

/** Asistencia de hoy y de los días anteriores (corregida), adelantos (algunos anulados) y vacaciones. */
async function asistencia(c: Ctx, todos: any[]): Promise<void> {
  const estados = ['presente', 'presente', 'presente', 'tardanza', 'falta', 'permiso', 'descanso'] as const;
  for (const [i, col] of todos.entries()) {
    const estado = estados[i % estados.length]!;
    await intentar(c, () => c.s.herramienta('asistencia_marcar', { colaboradorId: col.id, estado, entrada: estado === 'presente' || estado === 'tardanza' }));
    caso(c, `Asistencia: ${estado}`, col.nombre);
    for (const d of [1, 2, 3]) await intentar(c, () => c.s.herramienta('asistencia_corregir', { colaboradorId: col.id, fecha: hace(d), estado: estados[(i + d) % estados.length], motivo: 'Cargado desde el cuaderno de asistencia' }));
  }
}

async function movimientosDePersonal(c: Ctx, todos: any[]): Promise<void> {
  const hayAdelantos = await listar(c, 'adelantos_listar', { estado: 'todos' });
  await repetir(c, 'adelantos de sueldo', hayAdelantos.length, 60, async (i) => {
    const col = todos[i % todos.length];
    const a = await c.s.herramienta('adelanto_registrar', { colaboradorId: col.id, montoCentimos: c.az.int(5, 40) * 1000, fecha: hace(c.az.int(1, 90)), motivo: c.az.pick(['Quincena', 'Emergencia familiar', 'Pasajes', null]) });
    if (i % 12 === 11) await c.s.herramienta('adelanto_anular', { id: a.id, motivo: 'Se registró dos veces' }), caso(c, 'Adelanto anulado', a.codigo);
    else caso(c, 'Adelanto de sueldo', a.codigo);
  });
  await vacaciones(c, todos);
}

async function vacaciones(c: Ctx, todos: any[]): Promise<void> {
  if ((await listar(c, 'vacaciones_listar', { estado: 'todas' })).length > 0) return;
  for (const [i, col] of todos.slice(0, 20).entries()) {
    const final = (['pendiente', 'aprobada', 'rechazada', 'anulada'] as const)[i % 4]!;
    await intentar(c, async () => {
      const inicio = 10 + i * 3;
      const v = await c.s.herramienta('vacaciones_solicitar', { colaboradorId: col.id, desde: en(inicio), hasta: en(inicio + (i % 3) * 4 + 2) });
      if (final === 'aprobada' || final === 'anulada') await c.s.herramienta('vacaciones_resolver', { id: v.id, decision: 'aprobar' });
      if (final === 'rechazada') await c.s.herramienta('vacaciones_resolver', { id: v.id, decision: 'rechazar', motivo: 'Temporada alta de obras' });
      if (final === 'anulada') await c.s.herramienta('vacaciones_anular', { id: v.id, motivo: 'El colaborador cambió de planes' });
      caso(c, `Vacaciones: ${final}`, col.nombre);
    });
  }
}

export async function sembrarPersonal(c: Ctx): Promise<void> {
  if (!c.modulos.has('personal')) return;
  const hay = await listar(c, 'colaboradores_listar', { estado: 'todos' });
  await repetir(c, 'colaboradores', hay.length, 30, (i) => colaborador(c, i));
  const todos = await listar(c, 'colaboradores_listar');
  if (todos.length === 0) return;
  if (hay.length === 0) await asistencia(c, todos);
  await movimientosDePersonal(c, todos);
  // Cascada: cada adelanto propone su egreso de caja.
  if (c.modulos.has('registro')) await resolverBandeja(c, 'movimiento_registrar', { pendientes: 6, descartados: 3 });
}
