import type { RouteObject } from 'react-router';
import { perezosa } from '../../shared/rutas/perezosa.ts';

const p = () => import('./pantallas-de-agenda.ts');

// La agenda: el tablero de trabajo (Hoy en `/agenda`, Semana y Sin fecha) y el calendario del mes (`/agenda/mes`).
export const rutas: RouteObject[] = [
  { path: 'agenda', lazy: perezosa(p, (m) => <m.PantallaTableroDeTrabajo vista="hoy" />) },
  { path: 'agenda/semana', lazy: perezosa(p, (m) => <m.PantallaTableroDeTrabajo vista="semana" />) },
  { path: 'agenda/sin-fecha', lazy: perezosa(p, (m) => <m.PantallaTableroDeTrabajo vista="sin-fecha" />) },
  { path: 'agenda/mes', lazy: perezosa(p, (m) => <m.PantallaAgenda />) },
];
