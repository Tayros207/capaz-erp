import { describe, expect, it } from 'vitest';
import type { OperacionMcp } from '@capaz/shared';
import { camposDeEntrada, decisionesDe, estadoDeOperacion, filtrarOperaciones } from './logica-operaciones.ts';

const operacion = (x: Partial<OperacionMcp> = {}): OperacionMcp => ({
  nombre: 'notion-search', resumen: 'Busca páginas.', tituloExterno: null, descripcionExterna: null, clasificacion: 'escritura', estado: 'activa',
  motivo: 'sin_confirmar', sugerida: 'lectura', hashEsquema: 'a'.repeat(64), revisadaPor: null, revisadaEn: null, esquemaEntrada: {}, ...x,
});

describe('revisión de operaciones', () => {
  it('lo no revisado pide aprobación', () => {
    expect(estadoDeOperacion(operacion()).texto).toBe('Pide aprobación');
    expect(estadoDeOperacion(operacion({ clasificacion: 'lectura' })).texto).toContain('sin preguntar');
    expect(estadoDeOperacion(operacion({ estado: 'apagada' })).texto).toBe('Apagada');
  });

  it('marcar como lectura siempre pide aceptar una advertencia, más fuerte si sabemos que cambia cosas', () => {
    const lectura = (o: OperacionMcp) => decisionesDe(o).find((d) => d.clasificacion === 'lectura');
    expect(lectura(operacion())?.advertencia).toContain('SIN pedir aprobación');
    expect(lectura(operacion())?.advertencia).not.toContain('Ojo');
    expect(lectura(operacion({ sugerida: 'escritura' }))?.advertencia).toContain('Ojo');
  });

  it('marcar como lectura promete también que no manda datos a terceros', () => {
    const advertencia = decisionesDe(operacion()).find((d) => d.clasificacion === 'lectura')?.advertencia;
    expect(advertencia).toContain('No cambia nada');
    expect(advertencia).toContain('No manda datos a terceros');
  });

  it('las demás decisiones nunca dejan algo como lectura', () => {
    for (const o of [operacion(), operacion({ estado: 'apagada' }), operacion({ clasificacion: 'lectura', motivo: 'revisada' })]) {
      for (const d of decisionesDe(o).filter((x) => !x.advertencia)) expect(d.clasificacion).toBe('escritura');
    }
  });

  it('lo que no tiene arreglo no ofrece botones', () => {
    for (const motivo of ['nombre_invalido', 'nombre_duplicado', 'esquema_no_soportado'] as const) expect(decisionesDe(operacion({ motivo, estado: 'apagada' }))).toEqual([]);
  });

  it('filtra por estado y busca sin tildes', () => {
    const items = [operacion(), operacion({ nombre: 'b', resumen: 'Crea páginas.', clasificacion: 'lectura', motivo: 'revisada' }), operacion({ nombre: 'c', resumen: null, estado: 'apagada', motivo: 'esquema_cambiado' })];
    expect(filtrarOperaciones(items, 'sin_revisar', '').map((o) => o.nombre)).toEqual(['notion-search', 'c']);
    expect(filtrarOperaciones(items, 'lectura', '').map((o) => o.nombre)).toEqual(['b']);
    expect(filtrarOperaciones(items, 'apagadas', '').map((o) => o.nombre)).toEqual(['c']);
    expect(filtrarOperaciones(items, 'todas', 'paginas').map((o) => o.nombre)).toEqual(['notion-search', 'b']);
  });

  it('lista los datos que pide y tolera un esquema raro', () => {
    expect(camposDeEntrada({ type: 'object', required: ['query'], properties: { query: { type: 'string', description: 'Qué buscar' }, n: { type: ['integer', 'null'] }, raro: 7 } })).toEqual([
      { nombre: 'query', tipo: 'texto', obligatorio: true, descripcion: 'Qué buscar' },
      { nombre: 'n', tipo: 'número entero', obligatorio: false, descripcion: '' },
      { nombre: 'raro', tipo: 'dato', obligatorio: false, descripcion: '' },
    ]);
    expect(camposDeEntrada({})).toEqual([]);
    expect(camposDeEntrada({ properties: [1], required: 'x' })).toEqual([]);
  });
});
