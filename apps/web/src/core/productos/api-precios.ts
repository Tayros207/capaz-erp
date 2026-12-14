import type { EntradaDe } from '@capaz/shared';
import { llamar } from '../../shared/api/herramientas.ts';

// Precios de compra por proveedor (0050).

export const listarPreciosDeProveedor = (args: EntradaDe<'precios_proveedor_listar'>) => llamar('precios_proveedor_listar', args);
export const anotarPrecioDeProveedor = (args: EntradaDe<'precio_proveedor_anotar'>) => llamar('precio_proveedor_anotar', args);
export const anularPrecioDeProveedor = (id: string) => llamar('precio_proveedor_anular', { id });
