import { describe, expect, it } from 'vitest';
import { AYUDAS_MCP } from './ayudas.js';

// Lo que lee quien revisa una operación antes de marcarla «lectura» (se usará sin aprobación, también tras contenido de fuera).

describe('la ayuda de revisar una operación', () => {
  it('dice que «lectura» es también no enviar datos a terceros, no solo no escribir', () => {
    const { paraQueSirve, erroresComunes } = AYUDAS_MCP.operacionRevisar;
    expect(paraQueSirve).toContain('no envía datos a terceros');
    expect(erroresComunes.some((e) => e.includes('mandar datos a otro sitio'))).toBe(true);
    expect(erroresComunes.some((e) => e.includes('algo que escribe'))).toBe(true);
  });
});

describe('la ayuda de consultar y de ver las operaciones', () => {
  it('dice que en un servidor agregado a mano «listar y consultar» da una consulta útil por conversación', () => {
    expect(AYUDAS_MCP.consultar.erroresComunes.some((e) => e.includes('agregado a mano') && e.includes('UNA sola consulta útil por conversación'))).toBe(true);
  });

  it('dice que al asistente solo le llega el texto de las operaciones revisadas por un administrador', () => {
    expect(AYUDAS_MCP.operacionesListar.paraQueSirve).toContain('operaciones que revisó un administrador');
  });
});
