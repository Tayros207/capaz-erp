import type { AccesoDeModulo, MotivoDeAcceso, Yo } from '@capaz/shared';

/** El acceso de esta persona al módulo, o nulo si el módulo no existe o no puede entrar. */
export function accesoA(yo: Yo | null | undefined, codigo: string): AccesoDeModulo | null {
  const modulo = yo?.modulos.find((m) => m.codigo === codigo);
  return modulo && modulo.acceso.puedeEntrar ? modulo.acceso : null;
}

/**
 * Por qué tiene o no tiene acceso al módulo (`no_contratado`: la empresa no lo tiene; `sin_asignar` o `suspendido`: la empresa
 * lo tiene y esta persona no entra), o nulo si el módulo ni figura. `accesoA` pierde esa diferencia.
 */
export function motivoDeAcceso(yo: Yo | null | undefined, codigo: string): MotivoDeAcceso | null {
  return yo?.modulos.find((m) => m.codigo === codigo)?.acceso.motivo ?? null;
}

/** Si puede crear y cambiar datos en el módulo (acceso completo, no solo lectura). */
export function puedeEscribirEn(yo: Yo | null | undefined, codigo: string): boolean {
  return accesoA(yo, codigo)?.puedeEscribir ?? false;
}

/** Las secciones ya construidas del módulo, en su orden; vacío si no puede entrar. */
export function seccionesDe(yo: Yo | null | undefined, codigo: string) {
  if (!accesoA(yo, codigo)) return [];
  return yo?.modulos.find((m) => m.codigo === codigo)?.secciones.filter((s) => s.construida) ?? [];
}
