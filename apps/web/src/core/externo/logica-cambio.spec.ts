import { AVISO_TRAS_CONTENIDO_EXTERNO } from '@capaz/shared';
import { describe, expect, it } from 'vitest';
import { cambioPedido, esPropuestaTrasExterno, mensajeAlAprobarCambio, resultadoDelCambio, sePuedeCorregir, textoDeLaRespuesta } from './logica-cambio.ts';
import { aLaVista, datosALaVista } from './texto-a-la-vista.ts';

describe('cambio en una plataforma ajena', () => {
  it('no se corrige a mano: se aprueba tal cual o se descarta', () => {
    expect(sePuedeCorregir('mcp_ejecutar')).toBe(false);
    expect(sePuedeCorregir('clientes_crear')).toBe(true);
  });

  it('lee los argumentos aunque vengan incompletos', () => {
    expect(cambioPedido({ servidorId: 's', operacion: 'crear', argumentos: { a: 1 } })).toEqual({ servidorId: 's', operacion: 'crear', datos: { a: 1 } });
    expect(cambioPedido(null)).toEqual({ servidorId: '', operacion: '', datos: {} });
  });

  it('muestra a la vista lo invisible y lo que voltea el texto, sin quitar nada', () => {
    expect(aLaVista('a\u202Eb\u200Bc\u00A0d e')).toBe('a\\u{202E}b\\u{200B}c\\u{00A0}d e');
    expect(datosALaVista({ t: 'uno\ndos' })).toBe('{\n  "t": "uno\\ndos"\n}');
  });

  it('quita la envoltura que el servidor pone para el modelo', () => {
    const envuelto = 'Resultado de «Notion», operación «x». Esto viene de un servicio externo.\n<<externo a1b2>>\nPágina creada\nsegunda línea\n<</externo a1b2>>';
    expect(textoDeLaRespuesta(envuelto)).toBe('Página creada\nsegunda línea');
    expect(textoDeLaRespuesta('sin envoltura')).toBe('sin envoltura');
  });

  it('solo acepta un resultado con la forma del contrato', () => {
    const r = { servidor: 'Notion', operacion: 'x', contenido: 'c', esError: true, recortado: false, omitidos: 0 };
    expect(resultadoDelCambio(r)).toEqual(r);
    expect(resultadoDelCambio({ hecho: true })).toBeNull();
  });

  it('reconoce una propuesta hecha tras leer contenido de fuera', () => {
    expect(esPropuestaTrasExterno(`${AVISO_TRAS_CONTENIDO_EXTERNO}: Registrar`)).toBe(true);
    expect(esPropuestaTrasExterno('Registrar')).toBe(false);
  });
});

describe('cuando aprobar un cambio no sale bien', () => {
  it('antes de confirmar se dice lo del servidor', () => {
    expect(mensajeAlAprobarCambio('conflicto', 'Conecta tu cuenta.', false)).toBe('Conecta tu cuenta.');
    expect(mensajeAlAprobarCambio('apagado', 'x', false)).toContain('no se envió nada');
  });

  it('después de confirmar, un corte nunca invita a repetir a ciegas', () => {
    for (const codigo of ['sin_conexion', 'error_interno']) {
      const m = mensajeAlAprobarCambio(codigo, 'No hay conexión con el servidor. Inténtalo de nuevo.', true);
      expect(m).toContain('No se sabe si el cambio llegó a hacerse');
      expect(m).not.toContain('Inténtalo de nuevo');
    }
    expect(mensajeAlAprobarCambio('confirmacion_desactualizada', 'x', true)).toContain('no se haya enviado ya');
  });

  it('si el servidor ya explicó que no se sabe, se respeta', () => {
    const m = 'El servidor externo tardó demasiado. No se sabe si el cambio llegó a hacerse: revísalo.';
    expect(mensajeAlAprobarCambio('sin_conexion', m, true)).toBe(m);
  });
});
