import { Link } from 'react-router';
import { FONDO_DE_ACENTO } from '../../../app/carcasa/acento.ts';
import { IconoMenu } from '../../../app/carcasa/iconos-menu.tsx';
import { menuDesdeYo } from '../../../app/carcasa/menu.ts';
import { useYo } from '../../../shared/sesion/use-yo.ts';
import { EncabezadoDePagina } from '../../../shared/ui/datos/encabezado-de-pagina.tsx';
import { EstadoVacio } from '../../../shared/ui/estado-vacio.tsx';
import { Insignia } from '../../../shared/ui/insignia.tsx';
import { unir } from '../../../shared/ui/unir.ts';

/** Lista de los módulos dados de baja: se entra a consultar, nunca a cambiar. */
export function PantallaDadosDeBaja() {
  const yo = useYo();
  const items = yo?.empresa ? menuDesdeYo(yo).dadosDeBaja : [];
  return (
    <div className="flex flex-col gap-4">
      <EncabezadoDePagina titulo="Dados de baja" migas={[{ texto: 'Ajustes' }, { texto: 'Dados de baja' }]} />
      {items.length === 0 ? (
        <EstadoVacio titulo="No hay módulos dados de baja" descripcion="Cuando tu empresa dé de baja un módulo, aquí podrás seguir consultando lo que registraste." icono="carpeta" />
      ) : (
        <>
          <p className="max-w-prose text-sm text-texto-suave">
            Estos módulos ya no están en el menú. Lo que registraste en ellos no se borró: puedes entrar a consultarlo cuando quieras, pero no cambiarlo. Para volver a usarlos, comunícate con Capaz.
          </p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {items.map((i) => (
              <li key={i.clave} className="flex *:flex-1">
                <Link
                  to={i.ruta!}
                  className="group flex items-start gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta transition duration-150 hover:-translate-y-0.5 hover:border-borde-fuerte hover:shadow-elevada"
                >
                  <span className={unir('grid size-11 shrink-0 place-items-center rounded-tarjeta text-texto-inverso opacity-60 shadow-tarjeta', FONDO_DE_ACENTO[i.acento] ?? 'bg-acento-gris')}>
                    <IconoMenu nombre={i.icono} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-texto">{i.nombre}</span>
                      <Insignia tono="neutro">Solo consulta</Insignia>
                    </span>
                    <span className="text-sm text-texto-suave">{i.ayuda ?? i.descripcion}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
