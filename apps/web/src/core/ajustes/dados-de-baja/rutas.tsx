import type { RouteObject } from 'react-router';
import { perezosa } from '../../../shared/rutas/perezosa.ts';

// `/ajustes/dados-de-baja`: módulos que la empresa dio de baja. Salen del menú, pero su información se
// sigue consultando para siempre en solo lectura (owner y admin). Se arma con `yo`: no necesita cargador.
export const rutas: RouteObject[] = [
  {
    path: 'ajustes/dados-de-baja',
    lazy: perezosa(() => import('./pantalla-dados-de-baja.tsx'), (m) => <m.PantallaDadosDeBaja />),
  },
];
