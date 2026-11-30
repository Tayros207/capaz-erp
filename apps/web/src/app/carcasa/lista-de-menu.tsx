import { NavLink } from 'react-router';
import { Insignia, type TonoDeInsignia } from '../../shared/ui/insignia.tsx';
import { unir } from '../../shared/ui/unir.ts';
import { SUAVE_DE_ACENTO } from './acento.ts';
import { IconoMenu } from './iconos-menu.tsx';
import { InsigniaDePendientes } from './insignia-de-pendientes.tsx';
import type { EstadoDeItem, ItemDeMenu, MenuDeYo } from './menu.ts';
import { solicitarModulo } from './solicitar.ts';

export const TONO_DE_ESTADO: Record<EstadoDeItem, TonoDeInsignia> = {
  entra: 'exito', prueba: 'info', solo_lectura: 'aviso', bloqueado: 'neutro', proximamente: 'neutro',
};

/** `iconos`: solo iconos; `auto`: solo iconos únicamente en tableta; `completo`: siempre con texto. */
export type ModoDeMenu = 'completo' | 'iconos' | 'auto';

type Props = {
  menu: MenuDeYo;
  modo: ModoDeMenu;
  alNavegar?: () => void;
  /** Borradores por aprobar: se muestra como insignia en «Bandeja». */
  pendientes?: number;
};

const SOLO_LECTORES: Record<ModoDeMenu, string> = { completo: '', iconos: 'sr-only', auto: 'md:max-lg:sr-only' };
const OCULTO: Record<ModoDeMenu, string> = { completo: '', iconos: 'hidden', auto: 'md:max-lg:hidden' };

const SOBRE_ICONO: Record<ModoDeMenu, string> = { completo: '', iconos: 'absolute top-0.5 right-0.5', auto: 'md:max-lg:absolute md:max-lg:top-0.5 md:max-lg:right-0.5' };

const base = 'relative flex min-h-9 items-center gap-3 rounded-control px-2.5 text-sm text-lateral-texto transition-colors duration-150';

function Fila({ item, modo, alNavegar, pendientes }: { item: ItemDeMenu; modo: ModoDeMenu; alNavegar?: () => void; pendientes: number }) {
  const texto = unir('min-w-0 flex-1 truncate', SOLO_LECTORES[modo]);
  const conTitulo = modo !== 'completo';
  if (item.ruta) {
    return (
      <NavLink to={item.ruta} onClick={alNavegar} title={conTitulo ? item.nombre : undefined}
        className={({ isActive }) => unir(base, 'hover:bg-lateral-activo/60', isActive && 'bg-lateral-activo font-medium text-lateral-activo-texto')}>
        <span className={unir('grid size-7 shrink-0 place-items-center rounded-control', SUAVE_DE_ACENTO[item.acento] ?? SUAVE_DE_ACENTO.gris)}>
          <IconoMenu nombre={item.icono} />
        </span>
        <span className={unir('flex min-w-0 flex-1 flex-col py-1 leading-tight', SOLO_LECTORES[modo])}>
          <span className="truncate">{item.nombre}</span>
          {item.ayuda ? <span className="truncate text-xs font-normal text-lateral-suave">{item.ayuda}</span> : null}
          {item.etiqueta ? <span className="truncate text-xs font-normal text-lateral-suave">{item.etiqueta}</span> : null}
        </span>
        {item.clave === 'bandeja' ? <InsigniaDePendientes cantidad={pendientes} className={SOBRE_ICONO[modo]} /> : null}
      </NavLink>
    );
  }
  return (
    <div className={unir(base, 'flex-wrap py-2 opacity-80')} title={conTitulo ? `${item.nombre} · ${item.nota}` : undefined}>
      <IconoMenu nombre="candado" />
      <span className={texto}>{item.nombre}</span>
      <div className={unir('flex w-full flex-wrap items-center gap-2', OCULTO[modo])}>
          <span className="w-full pl-8 text-xs text-lateral-suave">{item.nota}</span>
          {item.accion ? (
            <button type="button" className="ml-8 cursor-pointer rounded-control border border-lateral-borde px-3 py-1 text-xs font-medium hover:bg-lateral-activo/60"
              onClick={() => void solicitarModulo(item.accion!.codigo, item.nombre)}>
              Solicitar
            </button>
          ) : (
            <Insignia tono="neutro">{item.etiqueta}</Insignia>
          )}
      </div>
    </div>
  );
}

function Grupo({ titulo, items, modo, alNavegar, pendientes }: { titulo?: string; items: ItemDeMenu[]; modo: ModoDeMenu; alNavegar?: () => void; pendientes: number }) {
  return (
    <section aria-label={titulo} className="flex flex-col gap-0.5">
      {titulo ? <h2 className={unir('px-2.5 pt-4 pb-1 text-[0.6875rem] font-medium tracking-wider text-lateral-suave uppercase', SOLO_LECTORES[modo])}>{titulo}</h2> : null}
      {items.map((i) => <Fila key={i.clave} item={i} modo={modo} alNavegar={alNavegar} pendientes={pendientes} />)}
      {items.length === 0 ? <p className={unir('px-3 pb-1 text-xs text-lateral-suave', SOLO_LECTORES[modo])}>Sin módulos disponibles todavía.</p> : null}
    </section>
  );
}

function PorSolicitar({ items, modo }: { items: ItemDeMenu[]; modo: ModoDeMenu }) {
  if (items.length === 0) return null;
  return (
    // Con el menú reducido a iconos no hay sitio para explicarlos.
    <details className={unir('pt-3', OCULTO[modo])}>
      <summary className="flex min-h-9 cursor-pointer items-center gap-2 rounded-control px-2.5 text-sm text-lateral-suave select-none hover:bg-lateral-activo/60">
        Más módulos ({items.length})
      </summary>
      <div className="flex flex-col gap-0.5 pt-1">
        {items.map((i) => <Fila key={i.clave} item={i} modo={modo} pendientes={0} />)}
      </div>
    </details>
  );
}

/** Todo el menú: núcleo, familias y ajustes. Lo usan la barra lateral y la hoja «Más» del móvil. */
export function ListaDeMenu({ menu, modo, alNavegar, pendientes = 0 }: Props) {
  return (
    <>
      <Grupo items={menu.nucleo} modo={modo} alNavegar={alNavegar} pendientes={pendientes} />
      {menu.familias.map((f) => {
        // En el menú va lo que se puede abrir (o está por llegar). Lo no asignado sigue en Inicio › «Todos tus módulos»;
        // lo que se puede solicitar se junta abajo, plegado.
        const items = f.items.filter((i) => i.estado !== 'bloqueado');
        return items.length === 0 && f.items.length > 0 ? null : <Grupo key={f.familia} titulo={f.nombre} items={items} modo={modo} alNavegar={alNavegar} pendientes={pendientes} />;
      })}
      <PorSolicitar items={menu.familias.flatMap((f) => f.items).filter((i) => i.accion !== null)} modo={modo} />
      <Grupo titulo="Ajustes" items={menu.ajustes} modo={modo} alNavegar={alNavegar} pendientes={pendientes} />
      {menu.operador?.length ? <Grupo titulo="Operador" items={menu.operador} modo={modo} alNavegar={alNavegar} pendientes={pendientes} /> : null}
    </>
  );
}
