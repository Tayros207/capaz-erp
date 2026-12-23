import { Link } from 'react-router';
import { FONDO_DE_ACENTO } from '../../app/carcasa/acento.ts';
import { menuDesdeYo, type ItemDeMenu } from '../../app/carcasa/menu.ts';
import { IconoMenu } from '../../app/carcasa/iconos-menu.tsx';
import { TONO_DE_ESTADO } from '../../app/carcasa/lista-de-menu.tsx';
import { puedeDictar } from '../agente/logica-panel.ts';
import { accesoA } from '../../shared/sesion/acceso.ts';
import { solicitarModulo } from '../../app/carcasa/solicitar.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { unir } from '../../shared/ui/unir.ts';
import { AccionesDeInicio } from './acciones-de-inicio.tsx';
import { CuantoMeTocaPagar } from './cuanto-me-toca-pagar.tsx';
import { CuentaloAlAsistente } from './cuentalo-al-asistente.tsx';
import { LoQueViene } from './lo-que-viene.tsx';
import { PantallaMiDia } from './pantalla-mi-dia.tsx';
import { PrimerosPasos } from './primeros-pasos.tsx';

function Tarjeta({ item }: { item: ItemDeMenu }) {
  const bloqueado = item.ruta === null;
  const cuerpo = (
    <>
      <span className={unir('grid size-11 shrink-0 place-items-center rounded-tarjeta text-texto-inverso shadow-tarjeta', FONDO_DE_ACENTO[item.acento] ?? 'bg-acento-gris', bloqueado && 'opacity-50')}>
        <IconoMenu nombre={bloqueado ? 'candado' : item.icono} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-texto">{item.nombre}</span>
          {item.etiqueta ? <Insignia tono={TONO_DE_ESTADO[item.estado]}>{item.etiqueta}</Insignia> : null}
        </span>
        <span className="text-sm text-texto-suave">{item.nota || item.descripcion}</span>
      </span>
    </>
  );
  const base = 'group flex items-start gap-3 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta transition duration-150';
  if (!bloqueado) return <Link to={item.ruta!} className={unir(base, 'hover:-translate-y-0.5 hover:border-borde-fuerte hover:shadow-elevada')}>{cuerpo}</Link>;
  return (
    <div className={base}>
      {cuerpo}
      {item.accion ? (
        <Boton variante="secundario" onClick={() => void solicitarModulo(item.accion!.codigo, item.nombre)}>Solicitar</Boton>
      ) : null}
    </div>
  );
}

/** `/inicio`: qué quiero hacer, cómo va el día y qué hay que atender; al pie, los módulos (también están en el menú). */
export function PantallaInicio() {
  const yo = useYo();
  if (!yo?.empresa) return null;
  const menu = menuDesdeYo(yo);
  const primerNombre = yo.usuario.nombre.trim().split(/\s+/)[0] ?? '';
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8">
      <PantallaMiDia empresa={yo.empresa.nombre} saludo={`Hola, ${primerNombre}`} trasCifras={accesoA(yo, 'registro') ? <LoQueViene /> : null}>
        <PrimerosPasos key={yo.empresa.id} yo={yo} />
        {puedeDictar(yo) ? <CuentaloAlAsistente /> : null}
        <CuantoMeTocaPagar yo={yo} />
        {/* «Dictar» ya está en la caja de arriba. */}
        <AccionesDeInicio yo={yo} sin={puedeDictar(yo) ? ['dictar'] : []} />
      </PantallaMiDia>
      <details className="group rounded-tarjeta border border-borde bg-superficie p-4 shadow-sutil">
        <summary className="cursor-pointer rounded-chip font-titulo text-lg font-semibold text-texto select-none">Todos tus módulos</summary>
        <div className="mt-4 flex flex-col gap-4">
          {menu.familias.map((f) => (
            <section key={f.familia} aria-labelledby={`fam-${f.familia}`} className="flex flex-col gap-2">
              <h3 id={`fam-${f.familia}`} className="font-titulo text-sm font-semibold tracking-wide text-texto-suave uppercase">{f.nombre}</h3>
              {f.items.length === 0 ? (
                <p className="rounded-tarjeta border border-dashed border-borde-fuerte p-3 text-sm text-texto-suave">Sin módulos disponibles todavía.</p>
              ) : (
                <ul className="grid list-none gap-3 p-0 sm:grid-cols-2 xl:grid-cols-3">
                  {f.items.map((i) => <li key={i.clave} className="flex *:flex-1"><Tarjeta item={i} /></li>)}
                </ul>
              )}
            </section>
          ))}
        </div>
      </details>
    </div>
  );
}
