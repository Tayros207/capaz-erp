import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { OperacionMcp } from '@capaz/shared';
import { CLAVE_MCP } from '../../core/externo/servidores.ts';
import { datosOError } from '../../shared/api/consultas.ts';
import { confirmar } from '../../shared/ui/confirmar.ts';
import { notificar } from '../../shared/ui/notificar.ts';
import { actualizarOperaciones, CLAVE_OPERACIONES, listarOperaciones, revisarOperacion } from './api.ts';
import { mensajeDeFalloDeConexion } from './logica.ts';
import type { Decision } from './logica-operaciones.ts';

/** La lista fijada de una plataforma, pedirla de nuevo y decidir sobre cada operación. */
export function useOperaciones(servidorId: string) {
  const cliente = useQueryClient();
  const clave = [...CLAVE_OPERACIONES, servidorId];
  const lista = useQuery({ queryKey: clave, queryFn: async () => datosOError(await listarOperaciones(servidorId)) });
  const [ocupado, setOcupado] = useState<null | 'actualizar' | 'decidir'>(null);
  const [fallo, setFallo] = useState('');

  async function actualizar() {
    setOcupado('actualizar');
    setFallo('');
    const r = await actualizarOperaciones(servidorId);
    setOcupado(null);
    if (r.ok && 'datos' in r) {
      cliente.setQueryData(clave, r.datos);
      notificar('Lista actualizada desde la plataforma.', 'exito');
    } else if ('error' in r) setFallo(mensajeDeFalloDeConexion(r.error.codigo, r.error.mensaje));
  }

  async function decidir(o: OperacionMcp, d: Decision) {
    if (d.advertencia && !(await confirmar('Quitar la aprobación a esta operación', d.advertencia, { textoConfirmar: 'Sí, es solo lectura', peligroso: true }))) return;
    setOcupado('decidir');
    setFallo('');
    // La huella es la de la definición que está en pantalla: si cambió, el servidor no la acepta.
    const r = await revisarOperacion({ servidorId, nombre: o.nombre, hashEsquema: o.hashEsquema, clasificacion: d.clasificacion, estado: d.estado });
    await cliente.invalidateQueries({ queryKey: CLAVE_MCP });
    setOcupado(null);
    if (r.ok) notificar('Revisión guardada.', 'exito');
    else if ('error' in r) setFallo(mensajeDeFalloDeConexion(r.error.codigo, r.error.mensaje));
  }

  return { lista, ocupado, fallo, actualizar, decidir };
}
