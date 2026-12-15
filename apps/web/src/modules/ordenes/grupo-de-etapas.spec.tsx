import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GrupoDeEtapasDeEstado } from './grupo-de-etapas.tsx';
import { agruparEtapas } from './logica-etapas.ts';

const grupos = agruparEtapas([
  { id: 'd', nombre: 'Diseño', estado: 'en_proceso', posicion: 0, activa: true }, { id: 'i', nombre: 'Impresión', estado: 'en_proceso', posicion: 1, activa: true },
  { id: 'l', nombre: 'Listo para entregar', estado: 'listo', posicion: 0, activa: true },
]);
const html = (estado: string, hayLugar = true) => renderToStaticMarkup(<GrupoDeEtapasDeEstado grupo={grupos.find((g) => g.estado === estado)!} hayLugar={hayLugar} alCrear={() => undefined} alRenombrar={() => undefined} />);

describe('etapas de un estado', () => {
  it('lista cada etapa con subir, bajar, renombrar y archivar con nombres accesibles', () => {
    const h = html('en_proceso');
    for (const t of ['En proceso', 'Diseño', 'Impresión', 'aria-label="Subir «Impresión»"', 'aria-label="Bajar «Diseño»"', 'aria-label="Renombrar «Diseño»"', 'aria-label="Archivar «Impresión»"', 'Agregar etapa']) expect(h).toContain(t);
  });
  it('la única etapa de un estado no se puede archivar', () => {
    const h = html('listo');
    expect(h).toMatch(/<button[^>]*disabled=""[^>]*aria-label="Archivar «Listo para entregar»"/);
    expect(h).toContain('única etapa');
  });
  it('un estado sin etapas lo advierte', () => {
    expect(html('entregado')).toContain('no tiene etapas');
  });
  it('sin lugar no deja agregar más', () => {
    expect(html('en_proceso', false)).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>)[\s\S])*Agregar etapa/);
    expect(html('en_proceso', true)).not.toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>)[\s\S])*Agregar etapa/);
  });
});
