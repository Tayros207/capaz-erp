// El recorrido completo de la carga de ferretería, común a la terminal y al navegador. Sin nada propio de Node.
import type { Sesion } from '../http.ts';
import type { Ctx } from './base.ts';
import { sembrarCompras } from './compras.ts';
import { sembrarDinero } from './dinero.ts';
import { sembrarInventario } from './inventario.ts';
import { sembrarMaestros } from './maestros.ts';
import { sembrarGuias, sembrarPedidos } from './pedidos.ts';
import { sembrarPersonal, sembrarProduccion } from './taller.ts';
import { sembrarCotizaciones, sembrarCrm } from './ventas.ts';

export const MODULOS = ['registro', 'crm', 'ordenes', 'cotizador', 'insumos', 'compras', 'produccion', 'personal', 'reportes'];

/** El orden es la cascada. El nombre se escribe aquí porque el empaquetado puede cambiar el de la función. */
const PASOS: readonly (readonly [string, (c: Ctx) => Promise<void>])[] = [
  ['Catálogo y contactos', sembrarMaestros], ['Almacén', sembrarInventario], ['Compras', sembrarCompras], ['CRM', sembrarCrm], ['Cotizaciones', sembrarCotizaciones],
  ['Pedidos', sembrarPedidos], ['Guías', sembrarGuias], ['Taller', sembrarProduccion], ['Personal', sembrarPersonal], ['Dinero', sembrarDinero],
];

/** Módulos en los que la persona puede escribir en la empresa activa. */
export async function escribibles(s: Sesion): Promise<Set<string>> {
  const yo = await s.yo();
  return new Set<string>((yo?.modulos ?? []).filter((m: any) => m.acceso?.puedeEscribir).map((m: any) => m.codigo));
}

export async function cargar(c: Ctx): Promise<void> {
  for (const b of await c.s.todos('borradores_listar', { estado: 'pendiente' })) c.ajenos.add(b.id);
  for (const [nombre, paso] of PASOS) {
    c.log(`\n▶ ${nombre}`);
    await paso(c).catch((e: unknown) => c.log(`  ⚠ ${e instanceof Error ? e.message : String(e)}`));
  }
}

export function informe(c: Ctx): void {
  c.log('\n=== Casos cargados (cantidad · ejemplo para buscar en pantalla) ===');
  for (const [nombre, { n, ejemplo }] of [...c.casos].sort(([a], [b]) => a.localeCompare(b))) c.log(`  ${String(n).padStart(4)}  ${nombre}${ejemplo ? ` · ${ejemplo}` : ''}`);
  if (c.fallos.size === 0) return c.log('\nSin fallos.');
  c.log('\n=== No se pudo (cantidad · motivo) ===');
  for (const [motivo, n] of [...c.fallos].sort((a, b) => b[1] - a[1])) c.log(`  ${String(n).padStart(4)}  ${motivo}`);
}
