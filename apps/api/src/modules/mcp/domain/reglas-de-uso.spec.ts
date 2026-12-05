import { describe, expect, it } from 'vitest';
import { seGuarda } from './almacenable.js';
import { NOTION } from './catalogo-notion.js';
import { hashDeOperacion, type DefinicionDeOperacion } from './clasificacion.js';
import { MAX_SIMULTANEAS } from './limites.js';
import { LlamadasSimultaneas } from './simultaneas.js';
import { datosALaVista, lineaALaVista } from './texto-revisable.js';
import { definicionIntegra, veredictoDeFila, type FilaFijada } from './veredicto-de-fila.js';

const definicion: DefinicionDeOperacion = { name: 'buscar', description: 'Busca.', inputSchema: { type: 'object', properties: { q: { type: 'string' } } } };
const fila = (extra: Partial<FilaFijada> = {}): FilaFijada => ({
  nombre: 'buscar', hashEsquema: hashDeOperacion(definicion), definicion, clasificacion: 'lectura', estado: 'activa', revisadaPor: 'admin', cambiada: false, ...extra,
});
const reglas = { catalogo: null, operacionesNuevas: 'apagada' as const };

describe('el veredicto de una operación fijada', () => {
  it('revisada y con la definición de su huella, vale lo revisado', () => {
    expect(veredictoDeFila(fila(), reglas)).toMatchObject({ clasificacion: 'lectura', estado: 'activa', motivo: 'revisada' });
  });

  it('sin revisión nunca es lectura, diga lo que diga lo guardado', () => {
    expect(veredictoDeFila(fila({ revisadaPor: null }), reglas)).toMatchObject({ clasificacion: 'escritura', estado: 'apagada', motivo: 'sin_clasificar' });
  });

  it('una definición que no es la de su huella, o de otra operación, está apagada', () => {
    const alterada = { ...definicion, inputSchema: { type: 'object' } };
    for (const f of [fila({ definicion: alterada }), fila({ nombre: 'otra' }), fila({ definicion: null }), fila({ definicion: [] })]) {
      expect(definicionIntegra(f)).toBeNull();
      expect(veredictoDeFila(f, reglas)).toMatchObject({ clasificacion: 'escritura', estado: 'apagada', motivo: 'esquema_cambiado' });
    }
  });

  it('marcada como cambiada, apagada aunque la huella cuadre', () => {
    expect(veredictoDeFila(fila({ revisadaPor: null, cambiada: true }), reglas)).toMatchObject({ estado: 'apagada', motivo: 'esquema_cambiado' });
  });

  it('en Notion, una sin revisar se pide como escritura (aprobación), no como lectura', () => {
    const d = { ...definicion, name: 'notion-search' };
    const f = fila({ nombre: 'notion-search', definicion: d, hashEsquema: hashDeOperacion(d), revisadaPor: null });
    expect(veredictoDeFila(f, { catalogo: NOTION, operacionesNuevas: 'escritura' })).toMatchObject({ clasificacion: 'escritura', estado: 'activa', motivo: 'sin_confirmar', sugerida: 'lectura' });
  });
});

describe('lo que se muestra antes de aprobar una escritura', () => {
  it('escribe a la vista lo invisible, lo que cambia la dirección y los espacios raros, sin quitar nada', () => {
    const texto = datosALaVista({ titulo: 'Pagar\u202E 001\u200B\u00A0ya\u{E0041}\u2028fin', 'cla\u200Dve': 'á ñ 😀' });
    for (const marca of ['\\u{202E}', '\\u{200B}', '\\u{00A0}', '\\u{E0041}', '\\u{2028}', '\\u{200D}']) expect(texto).toContain(marca);
    expect(texto).toContain('á ñ 😀');
    for (const crudo of [0x200b, 0x200d, 0x202e, 0xa0, 0x2028, 0xe0041]) expect(texto, crudo.toString(16)).not.toContain(String.fromCodePoint(crudo));
  });

  it('un salto de línea dentro de un dato no puede fingir otra línea', () => {
    const texto = datosALaVista({ nota: 'bien\n"destino": "otro"' });
    expect(texto.split('\n')).toHaveLength(3);
    expect(texto).toContain('bien\\n\\"destino\\"');
    expect(lineaALaVista('Notion\nDirección: https://falso')).toBe('Notion\\nDirección: https://falso');
  });

  it('lo que el dato ya traía escrito como marca no se confunde con una marca nuestra', () => {
    expect(datosALaVista({ a: '\\u{200B}' })).toContain('\\\\u{200B}');
  });
});

describe('qué definiciones caben en la base', () => {
  it('una normal sí; con el carácter nulo, un medio par o demasiado grande, no', () => {
    expect(seGuarda(definicion)).toBe(true);
    expect(seGuarda({ ...definicion, description: 'a\u0000b' })).toBe(false);
    expect(seGuarda({ ...definicion, inputSchema: { type: 'object', properties: { 'x\u0000': {} } } })).toBe(false);
    expect(seGuarda({ ...definicion, description: 'a\uD800b' })).toBe(false);
    expect(seGuarda({ ...definicion, description: 'ñ'.repeat(120_000) })).toBe(false);
    expect(seGuarda({ ...definicion, description: '😀 par completo' })).toBe(true);
  });
});

describe('llamadas externas a la vez', () => {
  it('topa por persona, por empresa y en total, y soltar dos veces no regala lugares', () => {
    const l = new LlamadasSimultaneas({ persona: 2, empresa: 3, total: 4 });
    const a1 = l.tomar('A', 'ana')!;
    expect(l.tomar('A', 'ana')).not.toBeNull();
    expect(l.tomar('A', 'ana')).toBeNull();
    expect(l.tomar('A', 'beto')).not.toBeNull();
    expect(l.tomar('A', 'caro')).toBeNull();
    expect(l.tomar('B', 'dani')).not.toBeNull();
    expect(l.tomar('C', 'eva')).toBeNull();
    a1();
    a1();
    expect(l.tomar('C', 'eva')).not.toBeNull();
    expect(l.tomar('C', 'eva')).toBeNull();
  });

  it('el total deja conexiones libres: dos por llamada no agotan el grupo de 10', () => {
    expect(MAX_SIMULTANEAS.total * 2).toBeLessThan(10);
  });
});
