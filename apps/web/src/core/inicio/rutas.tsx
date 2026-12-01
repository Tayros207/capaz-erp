import type { RouteObject } from 'react-router';
import { perezosa } from '../../shared/rutas/perezosa.ts';

export const rutas: RouteObject[] = [{ path: 'inicio', lazy: perezosa(() => import('./pantallas-de-inicio.ts'), (m) => <m.PantallaInicio />) }];
