import { Command } from 'cmdk';
import { IconoMenu } from './iconos-menu.tsx';
import { CLASE_GRUPO, CLASE_ITEM, type ClienteEncontrado, type PedidoEncontrado } from './paleta-busqueda.ts';
import { datoDelCliente } from './paleta-logica.ts';

export function ClientesEncontrados({ opciones, texto, alElegir }: { opciones: ClienteEncontrado[]; texto: string; alElegir: (ruta: string) => void }) {
  if (opciones.length === 0) return null;
  return (
    <Command.Group heading="Clientes" className={CLASE_GRUPO}>
      {opciones.map((c) => (
        <Command.Item key={c.id} value={`cliente-${c.id}`} onSelect={() => alElegir(`/clientes/${c.id}`)} className={CLASE_ITEM}>
          <IconoMenu nombre="clientes" className="text-texto-suave" />
          <span className="flex-1 truncate">{c.nombre}</span>
          <span className="truncate text-xs text-texto-suave tabular-nums">{datoDelCliente(c, texto)}</span>
        </Command.Item>
      ))}
    </Command.Group>
  );
}

export function PedidosEncontrados({ opciones, alElegir }: { opciones: PedidoEncontrado[]; alElegir: (ruta: string) => void }) {
  if (opciones.length === 0) return null;
  return (
    <Command.Group heading="Pedidos" className={CLASE_GRUPO}>
      {opciones.map((p) => (
        <Command.Item key={p.id} value={`pedido-${p.id}`} onSelect={() => alElegir(`/m/ordenes/${p.id}`)} className={CLASE_ITEM}>
          <IconoMenu nombre="ventas" className="text-texto-suave" />
          <span className="flex min-w-0 flex-1 flex-col py-1">
            <span className="truncate">{p.trabajo || p.cliente}</span>
            <span className="truncate text-xs text-texto-suave">{p.cliente}</span>
          </span>
          <span className="shrink-0 text-xs text-texto-suave tabular-nums">{p.codigo || 'Borrador'}</span>
        </Command.Item>
      ))}
    </Command.Group>
  );
}
