// `proponerBorrador(tx, b)` es una función suelta (firma congelada, §6.2) y no puede inyectar el
// registro de herramientas: el proveedor de Nest lo conecta aquí al arrancar. Las pruebas conectan el suyo.

export type DatosDeHerramienta = { modulo: string; permiso: string | null; soloAdministracion?: boolean };
export type BuscarHerramienta = (nombre: string) => DatosDeHerramienta | undefined;

let buscar: BuscarHerramienta | null = null;

export function conectarCatalogo(b: BuscarHerramienta | null): void {
  buscar = b;
}

export function datosDeHerramienta(nombre: string): DatosDeHerramienta | undefined {
  if (!buscar) throw new Error('Los borradores no están conectados al registro de herramientas.');
  return buscar(nombre);
}

/** Lo que una persona necesita para usar una herramienta, más allá de entrar a su módulo. */
export type QuienUsa = { permisos: readonly string[]; rol: string | null };

/**
 * ¿Esa persona puede usar la herramienta? Tiene su permiso y, si es solo de administración, es dueña o administradora.
 * Una herramienta que ya no existe no la usa nadie. Es la regla de la bandeja: lo que no puedes usar, no lo ves.
 */
export function puedeUsarHerramienta(quien: QuienUsa, nombre: string): boolean {
  const h = datosDeHerramienta(nombre);
  if (!h) return false;
  if (h.permiso !== null && !quien.permisos.includes(h.permiso)) return false;
  return !h.soloAdministracion || quien.rol === 'owner' || quien.rol === 'admin';
}
