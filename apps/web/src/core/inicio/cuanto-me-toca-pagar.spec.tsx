import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { expect, it } from 'vitest';
import type { Yo } from '@capaz/shared';
import { CuantoMeTocaPagar } from './cuanto-me-toca-pagar.tsx';

const yo = (permisos: string[], acceso: Record<string, unknown> = {}) => ({ permisos, modulos: [{ codigo: 'registro', acceso: { puedeEntrar: true, alcance: 'todos', ...acceso } }] }) as unknown as Yo;
const pintar = (y: Yo) => renderToStaticMarkup(<MemoryRouter><CuantoMeTocaPagar yo={y} /></MemoryRouter>);

it('el botón del Inicio sale solo a quien puede ver los reportes de toda la empresa', () => {
  expect(pintar(yo(['registro:reportes']))).toContain('href="/tributos"');
  for (const y of [yo([]), yo(['registro:reportes'], { alcance: 'propios' }), yo(['registro:reportes'], { puedeEntrar: false })]) expect(pintar(y)).toBe('');
});
