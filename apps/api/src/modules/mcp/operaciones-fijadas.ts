import { conPuntoDeGuardado, type Transaccion } from '../../infra/database/con-empresa.js';
import { seGuarda } from './domain/almacenable.js';
import { clasificarOperaciones, loQueDefine, type DefinicionDeOperacion, type Veredicto } from './domain/clasificacion.js';
import type { ReglasDelServidor } from './domain/veredicto-de-fila.js';
import * as repo from './repositories/operaciones.js';

// Fijar lo que publica un servidor (`tools/list`). Solo lo hace un administrador, y vale para toda la empresa.
// De cada operación se guarda exactamente lo que entra en su huella. Lo que cambió queda apagado y sin revisión; lo
// que no se puede guardar deja de estar fijado (nunca se sigue usando la definición anterior).

export type SinFijar = { veredicto: Veredicto; definicion: DefinicionDeOperacion };

/** Un guardado que la base rechace (algo ajeno que no previmos) no tumba el listado entero. */
async function intentar(tx: Transaccion, fn: (punto: Transaccion) => Promise<void>): Promise<boolean> {
  try {
    await conPuntoDeGuardado(tx, fn);
    return true;
  } catch {
    return false;
  }
}

/** `true` si quedó una fila que representa lo publicado. */
async function fijarUna(tx: Transaccion, servidorId: string, d: DefinicionDeOperacion, v: Veredicto, fila: repo.FilaDeOperacion | undefined): Promise<boolean> {
  if (v.motivo === 'nombre_invalido') return false;
  if (v.motivo === 'nombre_duplicado') {
    if (fila) await repo.marcarCambiada(tx, fila.id);
    return fila !== undefined;
  }
  const nueva = { servidorId, nombre: d.name, hashEsquema: v.hashEsquema, definicion: d, estado: v.estado };
  if (seGuarda(d) && (await intentar(tx, (punto) => repo.fijar(punto, nueva)))) return true;
  if (fila) await repo.olvidar(tx, fila.id);
  return false;
}

/** Guarda el listado y devuelve lo publicado que NO quedó fijado (para mostrarlo como no usable). */
export async function fijarListado(tx: Transaccion, servidorId: string, publicadas: readonly DefinicionDeOperacion[], reglas: ReglasDelServidor): Promise<SinFijar[]> {
  await repo.bloquearListado(tx, servidorId);
  const filas = new Map((await repo.listarOperaciones(tx, servidorId)).map((f) => [f.nombre, f]));
  const veredictos = clasificarOperaciones(publicadas, { catalogo: reglas.catalogo, fijadas: [...filas.values()], operacionesNuevas: reglas.operacionesNuevas });
  const vistas = new Set<string>();
  const sinFijar: SinFijar[] = [];
  for (const [i, v] of veredictos.entries()) {
    if (vistas.has(v.nombre)) continue;
    vistas.add(v.nombre);
    const definicion = loQueDefine(publicadas[i]!);
    if (!(await fijarUna(tx, servidorId, definicion, v, filas.get(v.nombre)))) {
      sinFijar.push({ veredicto: { ...v, clasificacion: 'escritura', estado: 'apagada', motivo: v.motivo === 'nombre_invalido' || v.motivo === 'nombre_duplicado' ? v.motivo : 'esquema_no_soportado' }, definicion });
    }
  }
  return sinFijar;
}
