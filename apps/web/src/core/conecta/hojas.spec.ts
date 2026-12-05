import { describe, expect, it } from 'vitest';
import { hojasDeExportacion } from './hojas.ts';

describe('el Excel de clientes y productos', () => {
  it('pone encabezados claros y conserva el número de documento como texto', () => {
    const csv = '﻿tipo,clase,nombre,tipo de documento,numero de documento,telefono,correo,direccion,notas\r\ncliente,persona,Ana,dni,01234567,\'+51 999,,,\r\n';
    const [h] = hojasDeExportacion('clientes', csv, 'Mi Empresa');
    expect(h!.columnas.map((c) => c.titulo).slice(0, 5)).toEqual(['Nombre o razón social', 'Tipo', 'Clase', 'Documento', 'Número']);
    expect(h!.filas).toEqual([['Ana', 'Cliente', 'Persona', 'DNI', '01234567', '+51 999', '', '', '']]);
  });

  it('el precio es un número con hasta tres decimales', () => {
    const csv = 'codigo,nombre,tipo,unidad,precio,afecto a igv,descripcion\r\nP1,Volante,producto,millar,0.125,no,\r\n';
    expect(hojasDeExportacion('productos', csv, '')[0]!.filas).toEqual([['P1', 'Volante', 'Producto', 'millar', 125, 'No', '']]);
  });
});
