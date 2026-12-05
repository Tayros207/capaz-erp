import type { FuenteExterna, MensajeDelAgente } from '@capaz/shared';
import { describe, expect, it } from 'vitest';
import { frenoDeLosMensajes, lugaresDelFreno, textoDelFreno, unirFreno } from './logica-freno.ts';

const notion: FuenteExterna = { tipo: 'mcp', servidorId: 's1', catalogo: true };
const internet: FuenteExterna = { tipo: 'internet', servidorId: null, catalogo: false };
const mensaje = (metadatos: Record<string, unknown>): Pick<MensajeDelAgente, 'metadatos'> => ({ metadatos });
const nombres = (id: string) => (id === 's1' ? 'Notion' : null);

describe('freno por contenido de fuera', () => {
  it('suma fuentes sin repetir', () => {
    expect(unirFreno(unirFreno(null, [notion]), [notion, internet]).fuentes).toEqual([notion, internet]);
  });

  it('una conversación sin marcas sigue normal', () => {
    expect(frenoDeLosMensajes([mensaje({}), mensaje({ frenado: false })])).toBeNull();
  });

  it('al recargar se ve por cualquiera de los mensajes', () => {
    expect(frenoDeLosMensajes([mensaje({}), mensaje({ fuentesExternas: [notion] }), mensaje({ frenado: true })])?.fuentes).toEqual([notion]);
    expect(frenoDeLosMensajes([mensaje({ frenado: true })])).toEqual({ fuentes: [] });
  });

  it('una marca que no se entiende frena igual', () => {
    expect(frenoDeLosMensajes([mensaje({ fuentesExternas: 'roto' })])).toEqual({ fuentes: [] });
  });

  it('dice de dónde con palabras', () => {
    expect(lugaresDelFreno([notion, internet], nombres)).toBe('Notion / internet');
    expect(lugaresDelFreno([{ ...notion, servidorId: 'x' }], nombres)).toBe('un servicio conectado');
    expect(lugaresDelFreno([{ tipo: 'mcp', servidorId: null, catalogo: false }, { tipo: 'borrador', servidorId: null, catalogo: false }], nombres)).toBe('otro servicio / una propuesta anterior');
  });

  it('haber visto solo la lista de operaciones de una plataforma también la nombra, sin repetirla', () => {
    expect(lugaresDelFreno([{ ...notion, tipo: 'mcp_operaciones' }, notion], nombres)).toBe('Notion');
  });

  it('el aviso explica qué cambia y cómo volver', () => {
    expect(textoDelFreno('Notion / internet')).toBe('Leí contenido de fuera (Notion / internet): desde aquí lo que cambie algo te lo dejo para aprobar. Abre una conversación nueva para volver a lo normal.');
    expect(textoDelFreno('')).not.toContain('(');
  });
});
