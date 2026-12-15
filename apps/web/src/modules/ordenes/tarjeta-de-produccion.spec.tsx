import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { EtapaDePedidoDto, PedidoDeListaDto } from '@capaz/shared';
import { TarjetaDeProduccion } from './tarjeta-de-produccion.tsx';

const pedido: PedidoDeListaDto = {
  id: 'p1', codigo: 'PED-0001', numero: 1, serie: 'PED', anio: 2026, clienteId: 'c1', clienteNombre: 'Imprenta Sol', estado: 'en_proceso', version: 1, fecha: '2026-12-01', entregaEl: '2026-12-14', atrasado: true,
  responsableId: 'u1', etapaId: 'e1', etapaNombre: 'Diseño', igvPorcentaje: 18, subtotalCentimos: 10_000, igvCentimos: 1_800, totalCentimos: 11_800, notas: null, sucursalId: null, origenTipo: null, origenId: null,
  confirmadoEn: null, entregadoEn: null, canceladoEn: null, motivoCancelacion: null, lineas: 2, creadoPor: 'u1', creadoEn: '2026-12-01T10:00:00.000Z', actualizadoEn: '2026-12-01T10:00:00.000Z',
  trabajo: { descripcion: 'Mil volantes', ficha: null },
};
const destinos: EtapaDePedidoDto[] = [{ id: 'e2', nombre: 'Impresión', estado: 'en_proceso', posicion: 1, activa: true }, { id: 'e3', nombre: 'Listo para entregar', estado: 'listo', posicion: 0, activa: true }];

const html = (puedeEditar: boolean, p = pedido, d = destinos) =>
  renderToStaticMarkup(<TarjetaDeProduccion pedido={p} hoy="2026-12-15" puedeEditar={puedeEditar} destinos={d} responsable="Luis" alAbrir={() => undefined} alMover={() => undefined} />);

describe('tarjeta de producción', () => {
  it('muestra cliente, trabajo, responsable, etapa y el plazo con texto', () => {
    const h = html(true);
    for (const t of ['Imprenta Sol', 'Mil volantes (+1 más)', 'PED-0001 · Luis', 'Etapa: Diseño', 'Atrasado 1 día']) expect(h).toContain(t);
  });
  it('con permiso: botón de avance de un toque y menú «Mover a…» con las etapas posibles', () => {
    const h = html(true);
    for (const t of ['Marcar como listo', 'Mover a…', 'Impresión', 'Listo para entregar (Listo)']) expect(h).toContain(t);
  });
  it('sin permiso de editar no hay avance ni «Mover a…»', () => {
    const h = html(false);
    expect(h).not.toContain('Mover a…');
    expect(h).not.toContain('Marcar como listo');
    expect(h).toContain('Abrir pedido');
  });
  it('un entregado dice cuándo salió y no ofrece moverlo', () => {
    const h = html(true, { ...pedido, estado: 'entregado', entregadoEn: '2026-12-14T15:00:00.000Z' }, []);
    expect(h).toContain('Entregado el 14/12/2026');
    expect(h).not.toContain('Mover a…');
  });
});
