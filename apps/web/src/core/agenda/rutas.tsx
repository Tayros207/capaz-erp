import type { RouteObject } from 'react-router';
import { perezosa } from '../../shared/rutas/perezosa.ts';

export const rutas: RouteObject[] = [{ path: 'agenda', lazy: perezosa(() => import('./pantallas-de-agenda.ts'), (m) => <m.PantallaAgenda />) }];
