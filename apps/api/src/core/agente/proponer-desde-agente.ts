import { AVISO_TRAS_CONTENIDO_EXTERNO, exito, REFERENCIA_TRAS_CONTENIDO_EXTERNO, type NombreDeHerramienta, type Respuesta } from '@capaz/shared';
import { NOTA_TRAS_CONTENIDO_EXTERNO } from './freno-externo.js';
import type { DatabaseService } from '../../infra/database/database.service.js';
import { proponerBorrador } from '../borradores/proponer.js';
import type { EjecutorDeHerramientas } from '../herramientas/ejecutor.js';
import type { ContextoDeHerramienta } from '../herramientas/tipos.js';
import type { ProponerDelBucle } from './tipos-del-turno.js';

// Lo que el asistente no ejecuta él mismo (lo que decide una persona, lo crítico, el dinero fuera de las guardas) queda como
// BORRADOR en la Bandeja, con origen «agente». Es el mismo camino que usan las reglas y el dictado: la persona lo aprueba con un
// clic y la herramienta se ejecuta entonces, con los permisos de quien aprueba. El resumen lo redacta el servidor, no el modelo.

export const NOTA_DE_BORRADOR = 'Quedó como borrador en la Bandeja. Una persona debe aprobarlo: todavía NO está hecho. Díselo así.';

type Dependencias = { ejecutor: Pick<EjecutorDeHerramientas, 'validar'>; db: Pick<DatabaseService, 'conEmpresa'>; conversacionId: string; turnoId: string };

export function crearProponerDesdeAgente({ ejecutor, db, conversacionId, turnoId }: Dependencias): ProponerDelBucle {
  return async (nombre: string, args: unknown, ctx: ContextoDeHerramienta, opciones = {}): Promise<Respuesta<unknown>> => {
    // Lo que ya no podría ejecutarse (sin permiso, módulo cerrado, argumentos mal formados) no se propone: el error vuelve al modelo.
    const v = ejecutor.validar(nombre, args, ctx);
    if (!v.ok) return v.respuesta;
    // Con la conversación frenada, el borrador queda identificado en su resumen (lo ve la persona) y en su referencia (para la pantalla).
    const fuera = opciones.trasContenidoExterno === true;
    const resumen = fuera ? `${AVISO_TRAS_CONTENIDO_EXTERNO}: ${v.herramienta.ayuda.titulo}` : v.herramienta.ayuda.titulo;
    const origenRef = `agente:${conversacionId}:${turnoId}${fuera ? REFERENCIA_TRAS_CONTENIDO_EXTERNO : ''}`;
    const { id } = await db.conEmpresa({ empresaId: ctx.empresaId, usuarioId: ctx.usuarioId }, (tx) =>
      proponerBorrador(tx, { herramienta: nombre as NombreDeHerramienta, args: v.datos, resumen, origen: 'agente', origenRef, propuestoPor: ctx.usuarioId }),
    );
    const nota = fuera ? `${NOTA_DE_BORRADOR} ${NOTA_TRAS_CONTENIDO_EXTERNO}` : NOTA_DE_BORRADOR;
    return exito({ propuesto: true, nota, borradores: [{ id, herramienta: nombre, resumen, args: v.datos, sugerencias: [] }] });
  };
}
