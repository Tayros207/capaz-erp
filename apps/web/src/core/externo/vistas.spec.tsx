import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LetreroDeFreno } from './aviso-de-freno.tsx';
import { AvisoTrasExterno } from './aviso-tras-externo.tsx';
import { ResultadoDelCambio } from './resultado-del-cambio.tsx';

const TRAMPA = '<img src="https://malo.example/x.png"> [ver](https://malo.example) https://malo.example';
const resultado = { servidor: 'Notion', operacion: 'x', contenido: `Resultado.\n<<externo ab>>\n${TRAMPA}\n<</externo ab>>`, esError: false, recortado: true, omitidos: 2 };

describe('lo que viene de fuera se pinta como texto', () => {
  it('la respuesta de la plataforma no carga imágenes ni crea enlaces', () => {
    const h = renderToStaticMarkup(<ResultadoDelCambio resultado={resultado} />);
    expect(h).not.toContain('<img');
    expect(h).not.toContain('<a ');
    expect(h).toContain('&lt;img');
    expect(h).toContain('Enviado a Notion');
    expect(h).toContain('solo el comienzo');
    expect(h).toContain('2 parte(s)');
  });

  it('un error de la plataforma se dice y no se descarta la respuesta', () => {
    const h = renderToStaticMarkup(<ResultadoDelCambio resultado={{ ...resultado, contenido: 'no tienes permiso', esError: true }} />);
    expect(h).toContain('Notion respondió con un error');
    expect(h).toContain('no tienes permiso');
  });

  it('el freno y la propuesta tras leer algo de fuera se anuncian', () => {
    const h = renderToStaticMarkup(<LetreroDeFreno lugares="Notion" alNueva={() => {}} />);
    expect(h).toContain('Leí contenido de fuera (Notion)');
    expect(h).toContain('Conversación nueva');
    expect(renderToStaticMarkup(<AvisoTrasExterno />)).toContain('role="note"');
  });
});
