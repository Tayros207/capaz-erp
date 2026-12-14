// Las pestañas de Dinero llevan solo lo de todos los días. Cierre, Antigüedad, Papelera y «Cuentas y categorías» se abren
// desde un botón de su pantalla y, mientras se está en una de ellas, salen también como pestaña para saber dónde se está.

const DE_TODOS_LOS_DIAS: ReadonlySet<string> = new Set(['movimientos', 'por-cobrar', 'por-pagar', 'caja']);
/** En el celular las cuatro tienen que caber sin desplazar. */
const NOMBRE_CORTO: Readonly<Record<string, string>> = { caja: 'Caja' };

export function pestanasDeDinero(secciones: ReadonlyArray<{ id: string; nombre: string; ruta: string }>, ruta: string): Array<{ a: string; texto: string }> {
  return secciones
    .filter((s) => DE_TODOS_LOS_DIAS.has(s.id) || ruta.startsWith(s.ruta))
    .map((s) => ({ a: s.ruta, texto: NOMBRE_CORTO[s.id] ?? s.nombre }));
}
