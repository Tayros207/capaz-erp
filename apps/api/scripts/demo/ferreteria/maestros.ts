// Sucursales, catálogo (~100) y contactos (~100), con los casos raros que aparecen en una ferretería real.
import { csvDeContactos, csvDeProductos, generarProductos } from '../datos.ts';
import { SECTORES, type Sector } from '../sectores.ts';
import { caso, intentar, listar, type Ctx } from './base.ts';

const base = SECTORES.find((s) => s.clave === 'ferreteria')!;
const SECTOR: Sector = { ...base, objetivoProductos: 92, clientes: 82, proveedores: 18 };

const ESPECIALES = [
  { caso: 'Servicio: flete a obra', args: { nombre: 'Flete a obra dentro de Lima Sur', tipo: 'servicio', unidad: 'viaje', precioUnitarioMilesimas: 60_000 } },
  { caso: 'Servicio: corte y dobladura', args: { nombre: 'Corte y dobladura de fierro', tipo: 'servicio', unidad: 'kg', precioUnitarioMilesimas: 850 } },
  { caso: 'Servicio: alquiler por día', args: { nombre: 'Alquiler de mezcladora por día', tipo: 'servicio', unidad: 'día', precioUnitarioMilesimas: 90_000 } },
  { caso: 'Producto sin precio', args: { nombre: 'Puerta metálica a medida', tipo: 'producto', unidad: 'unidad', precioUnitarioMilesimas: 0 } },
  { caso: 'Producto exonerado de IGV', args: { nombre: 'Manual técnico de albañilería', tipo: 'producto', unidad: 'unidad', precioUnitarioMilesimas: 25_000, afectoIgv: false } },
  { caso: 'Precio con milésimas (S/ 0.125)', args: { nombre: 'Perno autorroscante 8x1 (venta por unidad)', tipo: 'producto', unidad: 'unidad', precioUnitarioMilesimas: 125 } },
  { caso: 'Producto de precio muy alto', args: { nombre: 'Grupo electrógeno trifásico 20 kVA', tipo: 'producto', unidad: 'unidad', precioUnitarioMilesimas: 28_500_000 } },
  { caso: 'Nombre muy largo', args: { nombre: 'Tubería de PVC para desagüe de alta resistencia con campana y anillo de jebe, norma técnica peruana, 4 pulgadas x 3 metros', tipo: 'producto', unidad: 'unidad', precioUnitarioMilesimas: 42_500 } },
  { caso: 'Producto descontinuado (archivado)', args: { nombre: 'Foco incandescente 100 W (descontinuado)', tipo: 'producto', unidad: 'unidad', precioUnitarioMilesimas: 2_500 }, archivar: true },
] as const;

const CONTACTOS = [
  { caso: 'Cliente sin documento ni teléfono', args: { tipo: 'cliente', clase: 'persona', nombre: 'Maestro Pepe (obra de la esquina)' } },
  { caso: 'Cliente y proveedor a la vez', args: { tipo: 'ambos', clase: 'empresa', nombre: 'Maderera e Inversiones El Roble S.A.C.', telefono: '987654321' } },
  { caso: 'Cliente con notas de cobranza', args: { tipo: 'cliente', clase: 'empresa', nombre: 'Constructora Morosa del Sur E.I.R.L.', notas: 'No dar más crédito sin autorización del dueño.' } },
  { caso: 'Cliente con nombre casi repetido', args: { tipo: 'cliente', clase: 'empresa', nombre: 'Constructora Morosa del Sur' } },
  { caso: 'Cliente archivado', args: { tipo: 'cliente', clase: 'persona', nombre: 'Juan Pérez (ya no compra)' }, archivar: true },
] as const;

async function sucursales(c: Ctx): Promise<void> {
  const hay = await listar(c, 'sucursales_listar');
  for (const s of SECTOR.sucursales) {
    if (hay.length >= 2) break;
    if (hay.some((h: any) => h.codigo === s.codigo)) continue;
    const nueva = await intentar(c, () => c.s.herramienta('sucursal_crear', s));
    if (nueva) hay.push(nueva), caso(c, 'Sucursal adicional', s.nombre);
  }
  c.sucursales = await listar(c, 'sucursales_listar');
}

/** Crea los casos sueltos que no existan todavía (se reconocen por el nombre). */
async function especiales(c: Ctx, crear: string, archivar: string, hay: any[], filas: readonly { caso: string; args: { nombre: string }; archivar?: boolean }[]): Promise<void> {
  for (const f of filas) {
    if (hay.some((h) => h.nombre === f.args.nombre)) continue;
    const r = await intentar(c, () => c.s.herramienta(crear, f.args));
    if (!r) continue;
    if (f.archivar) await intentar(c, () => c.s.herramienta(archivar, { id: r.id }));
    caso(c, f.caso, f.args.nombre);
  }
}

async function productos(c: Ctx): Promise<void> {
  let hay = await listar(c, 'productos_listar', { estado: 'todos' });
  if (hay.length < 50) {
    const lote = generarProductos(SECTOR, c.az);
    await intentar(c, () => c.s.herramienta('importar_csv_aplicar', { entidad: 'productos', contenido: csvDeProductos(lote), separador: ';' }));
    caso(c, 'Catálogo importado por CSV', `${lote.length} productos`);
  }
  hay = await listar(c, 'productos_listar', { estado: 'todos' });
  await especiales(c, 'productos_crear', 'productos_archivar', hay, ESPECIALES);
  c.productos = await listar(c, 'productos_listar');
  c.log(`  productos activos: ${c.productos.length}`);
}

async function contactos(c: Ctx): Promise<void> {
  let hay = await listar(c, 'clientes_listar', { estado: 'todos' });
  if (hay.length < 50) {
    const { csv, total } = csvDeContactos(SECTOR, c.az);
    await intentar(c, () => c.s.herramienta('importar_csv_aplicar', { entidad: 'clientes', contenido: csv, separador: ';' }));
    caso(c, 'Contactos importados por CSV', `${total} contactos`);
  }
  hay = await listar(c, 'clientes_listar', { estado: 'todos' });
  await especiales(c, 'clientes_crear', 'clientes_archivar', hay, CONTACTOS);
  const activos = await listar(c, 'clientes_listar');
  c.clientes = activos.filter((x: any) => x.tipo !== 'proveedor');
  c.proveedores = activos.filter((x: any) => x.tipo !== 'cliente');
  c.log(`  contactos activos: ${c.clientes.length} clientes, ${c.proveedores.length} proveedores`);
}

export async function sembrarMaestros(c: Ctx): Promise<void> {
  await sucursales(c);
  await productos(c);
  await contactos(c);
}
