import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import type { ApunteDto } from '@capaz/shared';
import type { Evento } from './logica.ts';
import { tarjetaDeApunte, tarjetaDeEvento } from './logica-tarjetas.ts';
import { TarjetaDeTrabajoVista } from './tarjeta-de-trabajo.tsx';

const HOY = '2026-12-15';
const apunte = (extra: Partial<ApunteDto> = {}): ApunteDto => ({
  id: 'a1', titulo: 'Comprar cartulina', detalle: null, dia: HOY, atrasado: false, responsableId: 'u2', responsableNombre: 'Rosa', etiqueta: 'compras', pasos: [{ texto: 'a', hecho: true }, { texto: 'b', hecho: false }],
  enlace: { tipo: 'pedido', id: 'p1' }, posicion: 1, visibilidad: 'empresa', hecho: false, hechoEn: null, hechoPor: null, creadoPor: 'u1', creadoPorNombre: 'Luis',
  creadoEn: '2026-12-15T10:00:00.000Z', actualizadoEn: '2026-12-15T10:00:00.000Z', ...extra,
});
const entrega: Evento = { id: 'p1', dia: '2026-12-13', clase: 'entrega', titulo: 'Entregar a Imprenta Sol', detalle: 'PED-0001', ruta: '/m/ordenes/p1', montoCentimos: 11_800, responsableId: null };

function html(t: Parameters<typeof tarjetaDeApunte>[0] | Evento, puedeEditar = true) {
  const tarjeta = 'clase' in t ? tarjetaDeEvento(t) : tarjetaDeApunte(t);
  return renderToStaticMarkup(
    <MemoryRouter>
      <TarjetaDeTrabajoVista tarjeta={tarjeta} hoy={HOY} puedeEditar={puedeEditar} destinos={[{ dia: '2026-12-16', etiqueta: 'Mañana' }]} alAbrir={() => undefined} alAlternarHecho={() => undefined} alMoverA={() => undefined} alOrdenar={() => undefined} />
    </MemoryRouter>,
  );
}

describe('tarjeta del tablero de trabajo', () => {
  it('un apunte dice que es un apunte, con su etiqueta, responsable, pasos y enlace', () => {
    const h = html(apunte());
    for (const t of ['Apunte', 'compras', 'Rosa', '1 de 2 pasos', 'Comprar cartulina', 'Abrir pedido', 'href="/m/ordenes/p1"']) expect(h).toContain(t);
  });
  it('la casilla es un checkbox con nombre y estado; marcado, el título va tachado', () => {
    expect(html(apunte())).toContain('aria-label="Marcar «Comprar cartulina» como hecho"');
    const hecho = html(apunte({ hecho: true }));
    expect(hecho).toContain('aria-checked="true"');
    expect(hecho).toContain('line-through');
    expect(hecho).toContain('Volver a abrir');
  });
  it('sin permiso de anotar no hay menú y la casilla no se puede tocar', () => {
    const h = html(apunte(), false);
    expect(h).not.toContain('aria-haspopup');
    expect(h).toMatch(/role="checkbox"[^>]*disabled=""|disabled=""[^>]*role="checkbox"/);
    expect(html(apunte())).not.toMatch(/disabled=""[^>]*role="checkbox"|role="checkbox"[^>]*disabled=""/);
  });
  it('con permiso el menú ofrece mover a otro día, subir y bajar', () => {
    const h = html(apunte());
    for (const t of ['Mover a Mañana', 'Subir', 'Bajar', 'Abrir y editar']) expect(h).toContain(t);
  });
  it('un apunte atrasado lo dice con texto', () => {
    expect(html(apunte({ dia: '2026-12-12' }))).toContain('Atrasado 3 días');
    expect(html(apunte({ dia: '2026-12-12', hecho: true }))).not.toContain('Atrasado');
  });
  it('lo del ERP dice su origen, abre su pantalla y no se puede marcar', () => {
    const h = html(entrega);
    for (const t of ['Entrega', 'Entregar a Imprenta Sol', 'PED-0001', 'S/ 118.00', 'Atrasado 2 días', 'href="/m/ordenes/p1"']) expect(h).toContain(t);
    expect(h).not.toContain('role="checkbox"');
  });
  it('el texto del usuario sale escapado, nunca como HTML', () => {
    const h = html(apunte({ titulo: '<img src=x onerror=alert(1)>' }));
    expect(h).not.toContain('<img');
    expect(h).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });
});
