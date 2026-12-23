import { Navigate, type RouteObject } from 'react-router';
import { perezosa } from '../../shared/rutas/perezosa.ts';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';

const p = () => import('./pantallas-de-registro.ts');

// Pantallas de «registro» (Finanzas ligeras), bajo `m/registro/…` con marco propio (ficha §4.7).
export const rutas: RouteObject[] = [
  // Documentos imprimibles: fuera del marco (sin navegación de sección) para que la hoja salga limpia.
  { path: 'm/registro/deudas/:id/abonos/:abonoId/recibo', lazy: perezosa(p, (m) => <m.PantallaRecibo />) },
  { path: 'm/registro/deudas/:id/constancia', lazy: perezosa(p, (m) => <m.PantallaConstancia />) },
  { path: 'm/registro/estado-de-cuenta/:contactoId', lazy: perezosa(p, (m) => <m.PantallaEstadoDeCuenta />) },
  // La vista imprimible de un lote lleva números de cuenta completos: también fuera del marco, para que la hoja salga limpia.
  { path: 'm/registro/pagos/lotes/:id/imprimir', lazy: perezosa(p, (m) => <m.PantallaLoteImprimir />) },
  // Mostrador, contador y comprobantes van fuera de `m/registro` para que el menú no marque dos sitios; cada pantalla comprueba el acceso.
  { path: 'mostrador', lazy: perezosa(p, (m) => <m.PantallaMostrador />) },
  { path: 'contador', lazy: perezosa(p, (m) => <m.PantallaContador />) },
  { path: 'comprobantes', lazy: perezosa(p, (m) => <m.PantallaComprobantes />) },
  { path: 'tributos', lazy: perezosa(p, (m) => <m.PantallaTributos />) },
  {
    path: 'm/registro',
    lazy: perezosa(p, (m) => <m.MarcoDeRegistro />),
    children: [
      { index: true, element: <Navigate to="movimientos" replace /> },
      { path: 'movimientos', lazy: perezosa(p, (m) => <m.PantallaMovimientos />) },
      { path: 'movimientos/:id', lazy: perezosa(p, (m) => <m.PantallaMovimiento />) },
      { path: 'papelera', lazy: perezosa(p, (m) => <m.PantallaMovimientos key="papelera" papelera />) },
      { path: 'por-cobrar', lazy: perezosa(p, (m) => <m.PantallaDeudas tipo="por_cobrar" />) },
      { path: 'por-pagar', lazy: perezosa(p, (m) => <m.PantallaDeudas tipo="por_pagar" />) },
      { path: 'deudas/:id', lazy: perezosa(p, (m) => <m.PantallaDeuda />) },
      { path: 'caja', lazy: perezosa(p, (m) => <m.PantallaCaja />) },
      { path: 'cierre', lazy: perezosa(p, (m) => <m.PantallaCierre />) },
      { path: 'antiguedad', lazy: perezosa(p, (m) => <m.PantallaAntiguedad />) },
      { path: 'ajustes', lazy: perezosa(p, (m) => <m.PantallaAjustes />) },
      {
        path: 'pagos',
        lazy: perezosa(p, (m) => <m.MarcoDePagos />),
        children: [
          { index: true, lazy: perezosa(p, (m) => <m.PantallaBandeja />) },
          { path: 'lotes/:id', lazy: perezosa(p, (m) => <m.PantallaLote />) },
          { path: 'cuentas', lazy: perezosa(p, (m) => <m.PantallaCuentas />) },
          { path: 'resumen', lazy: perezosa(p, (m) => <m.PantallaResumen />) },
          { path: 'ajustes', lazy: perezosa(p, (m) => <m.PantallaAjustesDePagos />) },
          { path: ':id', lazy: perezosa(p, (m) => <m.PantallaPago />) },
        ],
      },
      { path: '*', element: <EstadoVacio titulo="No encontramos esta pantalla" icono="caja" /> },
    ],
  },
];
