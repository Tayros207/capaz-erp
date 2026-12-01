import { FAMILIAS, FAMILIAS_CLASICAS, NOMBRE_DE_FAMILIA, type Familia, type ModuloDeYo, type Yo } from '@capaz/shared';

// Función pura que convierte `yo` en la estructura del menú: núcleo, familias, ajustes y, si es operador, su grupo.
// La barra lateral, la barra inferior y las tarjetas de /inicio solo dibujan lo que sale de aquí.

/** Cómo se ve y qué permite un módulo. */
export type EstadoDeItem = 'entra' | 'prueba' | 'solo_lectura' | 'bloqueado' | 'proximamente';

export type AccionDeItem = { tipo: 'solicitar'; codigo: string };

export type ItemDeMenu = {
  clave: string;
  nombre: string;
  /** Destino al entrar; nulo si el item no se puede abrir. */
  ruta: string | null;
  icono: string;
  acento: string;
  estado: EstadoDeItem;
  /** Texto corto del estado («Prueba · 5 días», «Solo lectura», «Próximamente»…). Vacío si entra normal. */
  etiqueta: string;
  /** Explicación del bloqueo o de la limitación, para mostrar junto al item. */
  nota: string;
  accion: AccionDeItem | null;
  descripcion: string;
  /** Qué es, en palabras de todos los días: va bajo el nombre para quien recién empieza. */
  ayuda?: string;
};

export type FamiliaDeMenu = { familia: Familia; nombre: string; items: ItemDeMenu[] };

export type MenuDeYo = { nucleo: ItemDeMenu[]; familias: FamiliaDeMenu[]; ajustes: ItemDeMenu[]; operador?: ItemDeMenu[] };

export const RUTA_DE_MODULO = (codigo: string) => `/m/${codigo}`;

const fijo = (clave: string, nombre: string, ruta: string, icono: string, descripcion: string, acento = 'gris', ayuda?: string): ItemDeMenu => ({
  clave, nombre, ruta, icono, acento, estado: 'entra', etiqueta: '', nota: '', accion: null, descripcion, ...(ayuda && { ayuda }),
});

/** Los nombres que no se entienden solos llevan su traducción debajo (el nombre no cambia: se usa en todo el sistema). */
export const AYUDA_DE_MODULO: Record<string, string> = {
  registro: 'Dinero que entra y sale',
  crm: 'Ventas por cerrar',
  cotizador: 'Calcular precios',
  insumos: 'Materiales y stock',
  ordenes: 'Trabajos y entregas',
};

export const NUCLEO: readonly ItemDeMenu[] = [
  fijo('inicio', 'Inicio', '/inicio', 'inicio', 'Resumen de tu empresa', 'esmeralda'),
  fijo('bandeja', 'Bandeja', '/bandeja', 'bandeja', 'Lo que espera tu aprobación', 'ambar', 'Por aprobar'),
  fijo('clientes', 'Clientes', '/clientes', 'clientes', 'Tus clientes y contactos', 'cian'),
  fijo('productos', 'Productos', '/productos', 'productos', 'Lo que vendes', 'rosa'),
  fijo('precios', 'Precios', '/precios', 'precios', 'Precio anterior: ¿cuánto le cobramos la última vez?', 'gris', 'Cuánto cobraste antes'),
];

export const AJUSTES: readonly ItemDeMenu[] = [
  fijo('ajustes-empresa', 'Empresa', '/ajustes/empresa', 'empresa', 'Datos y zona horaria'),
  fijo('ajustes-usuarios', 'Usuarios', '/ajustes/usuarios', 'usuario', 'Personas y accesos'),
  fijo('ajustes-sucursales', 'Sucursales', '/ajustes/sucursales', 'sucursales', 'Locales de la empresa'),
  fijo('ajustes-conecta', 'Conecta', '/ajustes/conecta', 'conecta', 'Conexiones con otros sistemas'),
  fijo('ajustes-automatizaciones', 'Automatizaciones', '/ajustes/automatizaciones', 'automatizaciones', 'Reglas que trabajan solas'),
  fijo('ajustes-historial', 'Historial', '/ajustes/historial', 'historial', 'Quién hizo qué y cuándo'),
];

/** Solo se ofrece a operadores de la plataforma (`yo.operador`); la consola lo vuelve a comprobar en el servidor. */
export const OPERADOR: readonly ItemDeMenu[] = [
  fijo('plataforma', 'Plataforma', '/plataforma', 'plataforma', 'Empresas, módulos y planes de los clientes'),
];

const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);

/** Pantallas que no son un módulo contratable: aprovechan los que la persona ya tiene. */
function pantallasExtra(yo: Yo) {
  const acceso = (codigo: string) => yo.modulos.find((m) => m.codigo === codigo)?.acceso;
  const entra = (codigo: string) => acceso(codigo)?.puedeEntrar === true;
  return {
    agenda: entra('ordenes') || entra('registro') || entra('crm') ? [fijo('agenda', 'Agenda', '/agenda', 'agenda', 'Entregas, cobros y llamadas por día', 'cian')] : [],
    ventas: acceso('registro')?.puedeEscribir ? [fijo('mostrador', 'Mostrador', '/mostrador', 'mostrador', 'Vender al momento', 'esmeralda', 'Vender al momento')] : [],
    finanzas: entra('registro') ? [fijo('contador', 'Para tu contador', '/contador', 'contador', 'El mes en Excel', 'gris')] : [],
  };
}

/** Estado, etiqueta, nota y acción de un módulo según `yo`. Orden de prioridad: construcción, luego motivo de acceso. */
export function itemDeModulo(m: ModuloDeYo): ItemDeMenu {
  const base = {
    clave: `modulo-${m.codigo}`, nombre: m.nombre, icono: m.icono || m.codigo, acento: m.acento, descripcion: m.descripcion,
    ...(AYUDA_DE_MODULO[m.codigo] && { ayuda: AYUDA_DE_MODULO[m.codigo] }),
  };
  const ruta = RUTA_DE_MODULO(m.codigo);
  if (m.enConstruccion) {
    return { ...base, ruta: null, estado: 'proximamente', etiqueta: 'Próximamente', nota: 'Este módulo aún está en construcción.', accion: null };
  }
  const a = m.acceso;
  switch (a.motivo) {
    case 'activo':
      return { ...base, ruta, estado: 'entra', etiqueta: '', nota: '', accion: null };
    case 'prueba': {
      const d = a.diasDePrueba;
      const etiqueta = d === null ? 'Prueba' : `Prueba · ${d} ${plural(d, 'día', 'días')}`;
      return { ...base, ruta, estado: 'prueba', etiqueta, nota: '', accion: null };
    }
    case 'baja_solo_lectura':
      return { ...base, ruta, estado: 'solo_lectura', etiqueta: 'Solo lectura', nota: 'El módulo está dado de baja: puedes consultar, no cambiar.', accion: null };
    case 'suspendido':
      return { ...base, ruta, estado: 'solo_lectura', etiqueta: 'Suspendido', nota: 'El módulo está suspendido: puedes consultar, no cambiar.', accion: null };
    case 'no_contratado':
      return { ...base, ruta: null, estado: 'bloqueado', etiqueta: 'No contratado', nota: 'Tu empresa aún no tiene este módulo.', accion: { tipo: 'solicitar', codigo: m.codigo } };
    case 'sin_asignar':
      return { ...base, ruta: null, estado: 'bloqueado', etiqueta: 'Sin acceso', nota: 'Pide acceso a tu administrador.', accion: null };
  }
}

/** «1», «12», «99+»: lo que dice la insignia de pendientes; vacío si no hay ninguno. */
export function textoDeInsignia(n: number): string {
  if (n <= 0) return '';
  return n > 99 ? '99+' : String(n);
}

export const puedeAbrirse = (i: ItemDeMenu) => i.ruta !== null;

export function menuDesdeYo(yo: Yo): MenuDeYo {
  const porFamilia = new Map<Familia, ModuloDeYo[]>();
  for (const m of yo.modulos) {
    if (!m.acceso.visible) continue;
    porFamilia.set(m.familia, [...(porFamilia.get(m.familia) ?? []), m]);
  }
  const clasicas: readonly Familia[] = FAMILIAS_CLASICAS;
  const extra = pantallasExtra(yo);
  const familias: FamiliaDeMenu[] = [];
  for (const familia of FAMILIAS) {
    const modulos = porFamilia.get(familia) ?? [];
    if (modulos.length === 0 && !clasicas.includes(familia)) continue;
    const deModulos = [...modulos].sort((a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es')).map(itemDeModulo);
    const items = familia === 'ventas' ? [...extra.ventas, ...deModulos] : familia === 'finanzas' ? [...deModulos, ...extra.finanzas] : deModulos;
    familias.push({ familia, nombre: NOMBRE_DE_FAMILIA[familia], items });
  }
  // La agenda va después de la Bandeja.
  const nucleo = [...NUCLEO.slice(0, 2), ...extra.agenda, ...NUCLEO.slice(2)];
  return { nucleo, familias, ajustes: [...AJUSTES], operador: yo.operador ? [...OPERADOR] : [] };
}

/** Los cuatro destinos de la barra inferior móvil (el resto va en «Más»). */
export const DESTINOS_INFERIORES = ['inicio', 'bandeja', 'clientes', 'productos'] as const;

/**
 * Guarda de módulo: si la ruta es `/m/<codigo>/…` y esa persona no puede entrar, devuelve el aviso
 * para mostrar al redirigir a /inicio; si puede entrar (o no es ruta de módulo), nulo.
 */
export function avisoDeAccesoDenegado(yo: Yo, ruta: string): string | null {
  const coincide = /^\/m\/([^/]+)/.exec(ruta);
  if (!coincide) return null;
  const m = yo.modulos.find((x) => x.codigo === coincide[1]);
  if (!m) return 'Ese módulo no existe en tu empresa.';
  const item = itemDeModulo(m);
  if (puedeAbrirse(item)) return null;
  return item.estado === 'proximamente' ? `${m.nombre}: próximamente.` : `${m.nombre}: ${item.nota}`;
}
