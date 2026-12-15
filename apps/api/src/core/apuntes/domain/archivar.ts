/** Roles que administran la empresa. */
const ADMINISTRADORES = ['owner', 'admin'];

/** Un apunte lo archiva quien lo creó o quien administra la empresa (D7). */
export const puedeArchivarApunte = (d: { rol: string | null; usuarioId: string; creadoPor: string }): boolean =>
  d.creadoPor === d.usuarioId || (d.rol !== null && ADMINISTRADORES.includes(d.rol));
