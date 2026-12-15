import type { EstadoConEtapaDePedido, EtapaDePedidoDto } from '@capaz/shared';
import { clienteDeConsultas } from '../../shared/api/cliente-de-consultas.ts';
import { confirmar } from '../../shared/ui/confirmar.ts';
import { notificar } from '../../shared/ui/notificar.ts';
import { archivarEtapa, guardarEtapa } from './api.ts';
import { CLAVE_ETAPAS } from './claves.ts';
import { avisoDeArchivada, textoParaArchivar, type GrupoDeEtapas } from './logica-etapas.ts';
import { refrescarPedidos } from './acciones.ts';

// Lo que escribe «Ajustes de etapas». Cada acción avisa del resultado y refresca las etapas (y los pedidos, que cambian al archivar).

const refrescarEtapas = () => clienteDeConsultas.invalidateQueries({ queryKey: CLAVE_ETAPAS });

type Resultado = { ok: true } | { ok: false; mensaje: string };

/** Crea una etapa al final de su estado, o le cambia el nombre. El mensaje de rechazo del servidor vuelve tal cual, para mostrarlo en la hoja. */
export async function guardarNombreDeEtapa(nombre: string, destino: { id: string } | { estado: EstadoConEtapaDePedido }): Promise<Resultado> {
  const r = await guardarEtapa('id' in destino ? { id: destino.id, nombre } : { nombre, estado: destino.estado });
  if (r.ok && 'datos' in r) {
    notificar('id' in destino ? 'Etapa renombrada.' : `Etapa «${r.datos.nombre}» creada.`, 'exito');
    await refrescarEtapas();
    return { ok: true };
  }
  return { ok: false, mensaje: 'error' in r ? r.error.mensaje : 'No se pudo guardar la etapa.' };
}

/** Sube o baja una etapa a ese lugar dentro de su estado. */
export async function ponerEtapaEnLugar(id: string, posicion: number): Promise<void> {
  const r = await guardarEtapa({ id, posicion });
  if (!(r.ok && 'datos' in r) && 'error' in r) notificar(r.error.mensaje, 'error');
  await refrescarEtapas();
}

/** Archiva tras avisar a qué etapa pasan sus pedidos. */
export async function archivarConAviso(etapa: EtapaDePedidoDto, grupo: GrupoDeEtapas): Promise<void> {
  const acepto = await confirmar(`Archivar «${etapa.nombre}»`, textoParaArchivar(etapa, grupo), { textoConfirmar: 'Archivar', peligroso: true });
  if (!acepto) return;
  const r = await archivarEtapa(etapa.id);
  if (r.ok && 'datos' in r) {
    notificar(avisoDeArchivada(r.datos), 'exito');
    await Promise.all([refrescarEtapas(), refrescarPedidos()]);
    return;
  }
  if ('error' in r) notificar(r.error.mensaje, 'error');
  await refrescarEtapas();
}
