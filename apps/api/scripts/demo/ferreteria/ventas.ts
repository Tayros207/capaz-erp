// Venta antes del pedido: 100 oportunidades con sus actividades, listas de precios y cotizaciones en cada estado.
import { caso, centimos, en, hace, intentar, listar, repetir, resolverBandeja, tramo, type Ctx } from './base.ts';

const ASUNTOS = ['Enviar cotización', 'Llamar para seguimiento', 'Visitar la obra', 'Confirmar medidas', 'Resolver dudas de entrega', 'Pedir adelanto'];
const PROYECTOS = ['Techado de 2do piso', 'Cerco perimétrico', 'Baño completo', 'Instalación eléctrica', 'Pintado de fachada', 'Cimentación', 'Cocina nueva', 'Almacén techado'];
const MOTIVOS = ['Eligió a otro proveedor', 'Muy caro', 'Se postergó la obra', 'No volvió a contestar'];
const CUPOS_OP = [['nueva', 3], ['vencida', 2], ['agendada', 3], ['ganada', 3], ['perdida', 3], ['reabierta', 1], ['sin_monto', 1], ['movida', 4]] as const;

async function actividad(c: Ctx, oportunidadId: string, dias: number, completar: boolean): Promise<void> {
  const a = await c.s.herramienta('actividad_crear', {
    oportunidadId,
    tipo: c.az.pick(['llamada', 'reunion', 'mensaje', 'tarea', 'nota']),
    asunto: c.az.pick(ASUNTOS),
    venceEl: dias < 0 ? hace(-dias) : en(dias),
  });
  if (completar) await c.s.herramienta('actividad_completar', { id: a.id, nota: 'Hecho; pide una semana para decidir.' });
}

async function unaOportunidad(c: Ctx, etapas: any[], i: number): Promise<void> {
  const tipo = tramo(i, CUPOS_OP);
  const cliente = c.az.pick(c.clientes);
  const op = await c.s.herramienta('oportunidad_crear', {
    titulo: `${c.az.pick(PROYECTOS)} · ${cliente.nombre}`.slice(0, 150),
    clienteId: cliente.id,
    etapaId: etapas[i % etapas.length].id,
    montoEstimadoCentimos: tipo === 'sin_monto' ? null : centimos(c.az.int(150, 25_000)),
    fechaEsperada: tipo === 'vencida' ? hace(c.az.int(3, 30)) : en(c.az.int(2, 60)),
    sucursalId: c.sucursales[0]?.id ?? null,
  });
  if (tipo === 'ganada') await c.s.herramienta('oportunidad_ganar', { id: op.id });
  if (tipo === 'perdida' || tipo === 'reabierta') await c.s.herramienta('oportunidad_perder', { id: op.id, motivo: c.az.pick(MOTIVOS) });
  if (tipo === 'reabierta') await c.s.herramienta('oportunidad_reabrir', { id: op.id });
  if (tipo === 'movida') await c.s.herramienta('oportunidad_mover', { id: op.id, etapaId: etapas[(i + 1) % etapas.length].id });
  if (tipo === 'vencida') await actividad(c, op.id, -c.az.int(1, 15), false);
  if (tipo === 'agendada') await actividad(c, op.id, c.az.int(0, 10), false);
  if (tipo === 'movida') await actividad(c, op.id, -c.az.int(1, 10), true);
  caso(c, `Oportunidad ${tipo.replace('_', ' ')}`, op.codigo);
}

export async function sembrarCrm(c: Ctx): Promise<void> {
  if (!c.modulos.has('crm') || c.clientes.length === 0) return;
  await intentar(c, () => c.s.herramienta('crm_iniciar'));
  const etapas = (await listar(c, 'etapas_listar')).filter((e: any) => e.tipo === 'abierta');
  if (etapas.length === 0) return;
  const hay = await listar(c, 'oportunidades_listar', { estado: 'todas' });
  await repetir(c, 'oportunidades', hay.length, 100, (i) => unaOportunidad(c, etapas, i));
}

async function listasDePrecio(c: Ctx): Promise<any[]> {
  const hay = await listar(c, 'listas_precio_listar', { estado: 'todas' });
  const candidatos = c.productos.filter((p) => p.tipo === 'producto' && p.precioUnitarioMilesimas >= 1000);
  await repetir(c, 'listas de precios', hay.length, 30, async (i) => {
    const p = candidatos[i];
    const unitario = p.precioUnitarioMilesimas / 10; // céntimos por unidad
    await c.s.herramienta('lista_precio_crear', {
      nombre: p.nombre,
      productoId: p.id,
      p100Centimos: Math.round(unitario * 100),
      p1000Centimos: Math.round(unitario * 1000 * 0.92),
      p5000Centimos: Math.round(unitario * 5000 * 0.85),
    });
    caso(c, 'Lista de precios por volumen', p.nombre);
  });
  return listar(c, 'listas_precio_listar');
}

const CUPOS_COT = [['borrador', 2], ['emitida', 2], ['enviada', 2], ['aceptada', 4], ['rechazada', 2], ['anulada', 1], ['nueva_version', 1], ['duplicada', 1]] as const;

function lineasDeCotizacion(c: Ctx, listas: any[], i: number) {
  const n = i % 11 === 0 ? 8 : c.az.int(1, 4);
  return Array.from({ length: n }, (_, k) => {
    if (listas.length && (i + k) % 3 === 0) return { tipo: 'lista', listaId: c.az.pick(listas).id, cantidadMilesimas: c.az.pick([100, 200, 500, 1000]) * 1000 };
    const p = c.az.pick(c.productos.filter((x) => x.precioUnitarioMilesimas > 0));
    return { tipo: 'manual', productoId: p.id, descripcion: p.nombre, unidad: p.unidad, cantidadMilesimas: c.az.int(1, 60) * 1000, precioUnitarioMilesimas: p.precioUnitarioMilesimas };
  });
}

async function unaCotizacion(c: Ctx, listas: any[], i: number): Promise<void> {
  const tipo = tramo(i, CUPOS_COT);
  const cot = await c.s.herramienta('cotizacion_crear', {
    titulo: `${c.az.pick(PROYECTOS)} #${i + 1}`,
    clienteId: i % 13 === 0 && tipo === 'borrador' ? null : c.az.pick(c.clientes).id,
    conIgv: i % 7 !== 0,
    lineas: lineasDeCotizacion(c, listas, i),
    notas: i % 5 === 0 ? 'Precios válidos por 7 días. No incluye flete.' : null,
  });
  if (tipo === 'borrador') return caso(c, 'Cotización en borrador', cot.codigo);
  const id = cot.id;
  const emitida = await c.s.herramienta('cotizacion_emitir', { id, motivoMargenBajo: 'Cliente frecuente', aceptarPreciosDeHoy: true });
  if (tipo === 'anulada') await c.s.herramienta('cotizacion_anular', { id, motivo: 'Se cotizó el material equivocado' });
  else if (tipo === 'nueva_version') await c.s.herramienta('cotizacion_nueva_version', { id });
  else if (tipo === 'duplicada') await c.s.herramienta('cotizacion_duplicar', { id });
  else if (tipo !== 'emitida') await c.s.herramienta('cotizacion_marcar_enviada', { id });
  if (tipo === 'aceptada') await c.s.herramienta('cotizacion_aceptar', { id });
  if (tipo === 'rechazada') await c.s.herramienta('cotizacion_rechazar', { id, motivo: c.az.pick(MOTIVOS) });
  caso(c, `Cotización ${tipo.replace('_', ' ')}`, emitida.codigo);
}

export async function sembrarCotizaciones(c: Ctx): Promise<void> {
  if (!c.modulos.has('cotizador') || c.clientes.length === 0) return;
  await intentar(c, () => c.s.herramienta('cotizador_iniciar'));
  const listas = await listasDePrecio(c);
  const hay = await listar(c, 'cotizaciones_listar', { estado: 'todas' });
  await repetir(c, 'cotizaciones', hay.length, 100, (i) => unaCotizacion(c, listas, i));
  // Cascada: cada cotización aceptada propone su pedido en la bandeja.
  if (c.modulos.has('ordenes')) await resolverBandeja(c, 'pedido_crear', { pendientes: 4, descartados: 2 });
}
