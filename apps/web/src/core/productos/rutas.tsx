import type { RouteObject } from 'react-router';
import { perezosa } from '../../shared/rutas/perezosa.ts';

const p = () => import('./pantallas-de-productos.ts');

// `/productos` (lista con búsqueda y alta), `/productos/precios` (precios de compra por proveedor) y `/productos/:id` (ficha).
export const rutas: RouteObject[] = [
  { path: 'productos', lazy: perezosa(p, (m) => <m.ConConsultas><m.PantallaProductos /></m.ConConsultas>) },
  { path: 'productos/precios', lazy: perezosa(p, (m) => <m.ConConsultas><m.PantallaPreciosDeProveedor /></m.ConConsultas>) },
  { path: 'productos/:id', lazy: perezosa(p, (m) => <m.ConConsultas><m.PantallaFichaProducto /></m.ConConsultas>) },
];
