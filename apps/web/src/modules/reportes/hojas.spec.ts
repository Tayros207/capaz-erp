import { describe, expect, it } from 'vitest';
import { hojasDeIndicadores } from './hojas.ts';

describe('el Excel de indicadores', () => {
  it('agrupa por módulo y separa cantidades de montos', () => {
    const csv = '﻿Módulo,Indicador,Valor,Unidad\r\nPedidos,Confirmados,1,cantidad\r\nPedidos,Total confirmado,118.00,soles\r\nCRM,Nuevos,0,cantidad\r\n';
    const [h] = hojasDeIndicadores(csv, 'Mi Empresa', { desde: '2026-11-01', hasta: '2026-11-30' });
    expect(h!.filas).toEqual([{ seccion: 'Pedidos' }, ['Confirmados', 1, null], ['Total confirmado', null, 11800], { seccion: 'CRM' }, ['Nuevos', 0, null]]);
    expect(h!.notas.join(' ')).toContain('01/11/2026 al 30/11/2026');
  });
});
