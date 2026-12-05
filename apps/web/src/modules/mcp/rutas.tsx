import type { RouteObject } from 'react-router';
import { perezosa } from '../../shared/rutas/perezosa.ts';

const p = () => import('./pantallas-de-mcp.ts');

// `/m/mcp` (mis conexiones y administración) y `/conecta/retorno` (la vuelta del inicio de sesión en la otra
// plataforma, fuera de `/m/` porque su dirección es fija). Herramientas mcp_*.
export const rutas: RouteObject[] = [
  { path: 'conecta/retorno', lazy: perezosa(p, (m) => <m.PantallaRetorno />) },
  {
    path: 'm/mcp',
    lazy: perezosa(p, (m) => <m.MarcoDeMcp />),
    children: [
      { index: true, lazy: perezosa(p, (m) => <m.PantallaMisConexiones />) },
      { path: 'administrar', lazy: perezosa(p, (m) => <m.PantallaAdministrar />) },
      { path: 'administrar/:servidorId', lazy: perezosa(p, (m) => <m.PantallaOperaciones />) },
    ],
  },
];
