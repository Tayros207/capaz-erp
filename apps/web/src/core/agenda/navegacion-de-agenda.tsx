import { NavegacionDeSeccion } from '../../shared/ui/navegacion-de-seccion.tsx';

/** Las vistas de la agenda: el tablero de trabajo (Hoy, Semana, Sin fecha) y el calendario del mes. */
export function NavegacionDeAgenda() {
  return (
    <NavegacionDeSeccion
      etiqueta="Vistas de la agenda"
      secciones={[
        { a: '/agenda', texto: 'Hoy', fin: true },
        { a: '/agenda/semana', texto: 'Semana' },
        { a: '/agenda/sin-fecha', texto: 'Sin fecha' },
        { a: '/agenda/mes', texto: 'Mes' },
      ]}
    />
  );
}
