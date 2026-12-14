// Cuántas llamadas a herramientas están en vuelo y cómo terminó la última: lo que muestra el
// indicador «Guardando… / Guardado / Sin conexión». Solo cuenta; no toca la cola.
// Portado de Cotizín (`estado-del-llamador`), con un resultado más: `sin_conexion`.

export type ResultadoDelLlamador = 'ok' | 'error' | 'sin_conexion';

export type EstadoDelLlamador = {
  /** Llamadas que salieron y todavía no responden. */
  enVuelo: number;
  ultimoResultado: ResultadoDelLlamador | null;
  /** Cuántas llamadas han terminado (cada una renueva el «Guardado» de unos segundos). */
  terminadas: number;
};

export const ESTADO_INICIAL_DEL_LLAMADOR: EstadoDelLlamador = { enVuelo: 0, ultimoResultado: null, terminadas: 0 };

/** `lectura`: la llamada solo consultaba; no cuenta como guardar, aunque sí avisa si la red se cayó. */
export type EventoDelLlamador = { tipo: 'salio'; lectura?: true } | { tipo: 'termino'; ok: boolean; sinConexion?: boolean; lectura?: true };

function alConsultar(estado: EstadoDelLlamador, evento: EventoDelLlamador): EstadoDelLlamador {
  if (evento.tipo === 'salio') return estado;
  if (evento.sinConexion) return { ...estado, ultimoResultado: 'sin_conexion' };
  // Una consulta que llegó quita el «Sin conexión», sin borrar cómo terminó lo último que se guardó.
  return estado.ultimoResultado === 'sin_conexion' ? { ...estado, ultimoResultado: null } : estado;
}

export function reducirEstadoDelLlamador(estado: EstadoDelLlamador, evento: EventoDelLlamador): EstadoDelLlamador {
  if (evento.lectura) return alConsultar(estado, evento);
  if (evento.tipo === 'salio') return { ...estado, enVuelo: estado.enVuelo + 1 };
  return {
    enVuelo: Math.max(0, estado.enVuelo - 1),
    ultimoResultado: evento.ok ? 'ok' : evento.sinConexion ? 'sin_conexion' : 'error',
    terminadas: estado.terminadas + 1,
  };
}

/** Lo que dice el indicador, o nulo si no hay nada que decir (`guardadoVigente`: el «Guardado» aún no vence). */
export function textoDelIndicador(estado: EstadoDelLlamador, guardadoVigente: boolean): 'Guardando…' | 'Guardado' | 'Sin conexión' | null {
  if (estado.enVuelo > 0) return 'Guardando…';
  if (estado.ultimoResultado === 'sin_conexion') return 'Sin conexión';
  if (estado.ultimoResultado === 'ok' && guardadoVigente) return 'Guardado';
  return null;
}
