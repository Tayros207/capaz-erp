import { Command } from 'cmdk';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { CornerDownLeft, Search, Sparkles } from 'lucide-react';
import { pedirAlAsistente } from '../../core/agente/pedido-directo.ts';
import { useBusqueda } from '../../shared/ui/use-busqueda.ts';
import { IconoMenu } from './iconos-menu.tsx';
import type { ItemDeMenu, MenuDeYo } from './menu.ts';
import { destinoDePreguntaDePrecio } from '../../core/precios/logica.ts';
import { accionesRapidas, normalizar } from './paleta-logica.ts';
import { buscarClientes, buscarPedidos, CLASE_GRUPO, CLASE_ITEM } from './paleta-busqueda.ts';
import { ClientesEncontrados, PedidosEncontrados } from './paleta-resultados.tsx';

/** Fuera de la lista de resultados a propósito: así Enter nunca lo elige solo. */
function BotonDelAsistente({ texto, alPulsar }: { texto: string; alPulsar: () => void }) {
  return (
    <button type="button" onClick={alPulsar} onKeyDown={(e) => { if (e.key === 'Enter') e.stopPropagation(); }}
      className="flex min-h-(--alto-control) w-full cursor-pointer items-center gap-3 border-t border-borde px-5 py-2 text-left text-sm text-texto hover:bg-superficie-alta">
      <Sparkles aria-hidden className="size-4 shrink-0 text-asistente-2" />
      <span className="min-w-0 flex-1 truncate">Pedírselo al asistente: «{texto.trim()}»</span>
      <kbd className="hidden shrink-0 rounded-chip border border-borde px-1.5 py-0.5 text-[0.6875rem] text-texto-suave sm:block">Ctrl ↵</kbd>
    </button>
  );
}

/**
 * Paleta de comandos (Ctrl/Cmd + K): lleva a cualquier pantalla del menú a la que la persona tiene acceso,
 * ofrece accesos rápidos de los módulos activos y busca clientes y pedidos (por nombre, DNI, RUC o teléfono).
 */
export function PaletaDeComandos({ menu, abierta, alCambiar, puedeVerClientes, puedePedir }: { menu: MenuDeYo; abierta: boolean; alCambiar: (a: boolean) => void; puedeVerClientes: boolean; puedePedir: boolean }) {
  const navegar = useNavigate();
  const [texto, setTexto] = useState('');
  useEffect(() => {
    if (!abierta) setTexto('');
  }, [abierta]);

  const pantallas = useMemo(() => {
    const todas: Array<{ grupo: string; item: ItemDeMenu }> = [];
    for (const i of menu.nucleo) todas.push({ grupo: 'Principal', item: i });
    for (const f of menu.familias) for (const i of f.items) todas.push({ grupo: f.nombre, item: i });
    for (const i of menu.ajustes) todas.push({ grupo: 'Ajustes', item: i });
    for (const i of menu.operador ?? []) todas.push({ grupo: 'Operador', item: i });
    return todas.filter((p) => p.item.ruta);
  }, [menu]);
  const acciones = useMemo(() => accionesRapidas(pantallas.map((p) => p.item.ruta!)), [pantallas]);

  const q = normalizar(texto);
  const visibles = pantallas.filter((p) => !q || normalizar(`${p.item.nombre} ${p.grupo} ${p.item.descripcion}`).includes(q));
  const accionesVisibles = acciones.filter((a) => !q || normalizar(a.nombre).includes(q));
  // «cuánto le cobramos a X por Y» lleva directo a /precios con la búsqueda hecha (la pantalla vacía ya está en «Principal»).
  const preguntaDePrecio = puedeVerClientes ? destinoDePreguntaDePrecio(texto) : null;
  const buscaClientes = abierta && puedeVerClientes && q.length >= 2;
  const clientes = useBusqueda(texto, buscaClientes, buscarClientes, 250);
  const buscaPedidos = abierta && q.length >= 3 && pantallas.some((p) => p.item.ruta!.startsWith('/m/ordenes'));
  const pedidos = useBusqueda(texto, buscaPedidos, buscarPedidos, 250);

  function ir(ruta: string) {
    alCambiar(false);
    void navegar(ruta);
  }
  // Al asistente solo se le manda algo a propósito (botón o Ctrl+Enter): con Enter a secas se abre un resultado, nunca se envía.
  const ofreceAsistente = puedePedir && texto.trim().length >= 4;
  function pedir() {
    alCambiar(false);
    pedirAlAsistente(texto);
  }

  return (
    <Command.Dialog open={abierta} onOpenChange={alCambiar} label="Paleta de comandos" shouldFilter={false} loop
      overlayClassName="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px]"
      contentClassName="fixed top-[12vh] left-1/2 z-50 w-[min(36rem,calc(100%-1.5rem))] -translate-x-1/2 overflow-hidden rounded-tarjeta border border-borde bg-superficie text-texto shadow-elevada">
      <div className="flex items-center gap-3 border-b border-borde px-4">
        <Search aria-hidden className="size-4 shrink-0 text-texto-suave" strokeWidth={1.75} />
        <Command.Input value={texto} onValueChange={setTexto} onKeyDown={(e) => {
          if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || !ofreceAsistente) return;
          e.preventDefault();
          e.stopPropagation();
          pedir();
        }} placeholder={puedePedir ? 'Nombre, DNI, teléfono o lo que pasó…' : 'Nombre, DNI, RUC o teléfono…'}
          className="h-12 w-full bg-transparent text-sm text-texto outline-none focus-visible:!shadow-none placeholder:text-texto-suave" />
        <kbd className="hidden shrink-0 rounded-chip border border-borde px-1.5 py-0.5 text-[0.6875rem] text-texto-suave sm:block">Esc</kbd>
      </div>
      <Command.List className="max-h-[min(24rem,60dvh)] overflow-y-auto p-2">
        <Command.Empty className="px-3 py-8 text-center text-sm text-texto-suave">
          {clientes.cargando || pedidos.cargando ? 'Buscando…' : 'No hay resultados.'}
        </Command.Empty>
        {preguntaDePrecio ? (
          <Command.Group heading="Precios" className={CLASE_GRUPO}>
            <Command.Item value="precio-pregunta" onSelect={() => ir(preguntaDePrecio)} className={CLASE_ITEM}>
              <IconoMenu nombre="precios" className="text-texto-suave" />
              <span className="flex-1 truncate">Ver precio anterior: «{texto.trim()}»</span>
              <CornerDownLeft aria-hidden className="size-3.5 text-texto-suave opacity-0 group-data-[selected=true]:opacity-100" />
            </Command.Item>
          </Command.Group>
        ) : null}
        {accionesVisibles.length > 0 ? (
          <Command.Group heading="Acciones rápidas" className={CLASE_GRUPO}>
            {accionesVisibles.map((a) => (
              <Command.Item key={a.ruta} value={`accion-${a.ruta}`} onSelect={() => ir(a.ruta)} className={CLASE_ITEM}>
                <IconoMenu nombre={a.icono} className="text-texto-suave" />
                <span className="flex-1">{a.nombre}</span>
                <CornerDownLeft aria-hidden className="size-3.5 text-texto-suave opacity-0 group-data-[selected=true]:opacity-100" />
              </Command.Item>
            ))}
          </Command.Group>
        ) : null}
        {/* Al borrar o reabrir, la búsqueda conserva su última respuesta: solo se muestra si todavía se está buscando. */}
        <ClientesEncontrados opciones={buscaClientes ? clientes.opciones : []} texto={texto} alElegir={ir} />
        <PedidosEncontrados opciones={buscaPedidos ? pedidos.opciones : []} alElegir={ir} />
        {visibles.length > 0 ? (
          <Command.Group heading="Ir a" className={CLASE_GRUPO}>
            {visibles.map(({ grupo, item }) => (
              <Command.Item key={item.clave} value={`ir-${item.clave}`} onSelect={() => ir(item.ruta!)} className={CLASE_ITEM}>
                <IconoMenu nombre={item.icono} className="text-texto-suave" />
                <span className="flex-1 truncate">{item.nombre}</span>
                <span className="text-xs text-texto-suave">{grupo}</span>
              </Command.Item>
            ))}
          </Command.Group>
        ) : null}
      </Command.List>
      {ofreceAsistente ? <BotonDelAsistente texto={texto} alPulsar={pedir} /> : null}
      <div className="flex items-center gap-4 border-t border-borde bg-superficie-alta/60 px-4 py-2 text-xs text-texto-suave">
        <span>↑↓ moverse</span>
        <span>↵ abrir</span>
        <span className="ml-auto">Ctrl K</span>
      </div>
    </Command.Dialog>
  );
}
