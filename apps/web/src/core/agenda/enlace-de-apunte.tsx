import { useState } from 'react';
import { Link } from 'react-router';
import type { EnlaceDeApunte } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { llamar } from '../../shared/api/herramientas.ts';
import { accesoA } from '../../shared/sesion/acceso.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { CampoSelect } from '../../shared/ui/campo-select.tsx';
import type { Opcion } from '../../shared/ui/logica-selector.ts';
import { SelectorDeRegistro } from '../../shared/ui/selector-de-registro.tsx';
import { ETIQUETA_DE_ENLACE, rutaDeEnlace } from './logica-apunte.ts';

type TipoNuevo = '' | 'pedido' | 'cliente';

// El núcleo no importa módulos: busca pedidos y clientes por el nombre de la herramienta, como el resto de la agenda.
async function buscarPedidos(texto: string): Promise<Opcion[]> {
  if (texto.trim().length < 2) return [];
  const r = datosOError(await llamar('pedidos_listar', { estado: 'todos', texto: texto.trim().slice(0, 80), limite: 8 }));
  return r.items.map((p) => ({ id: p.id, nombre: p.codigo, detalle: p.clienteNombre }));
}
async function buscarClientes(texto: string): Promise<Opcion[]> {
  const r = datosOError(await llamar('clientes_buscar', { texto, limite: 8 }));
  return r.items.map((c) => ({ id: c.id, nombre: c.nombre, ...(c.documentoNumero && { detalle: c.documentoNumero }) }));
}

function EnlaceActual({ enlace, alQuitar, deshabilitado }: { enlace: EnlaceDeApunte; alQuitar: () => void; deshabilitado: boolean }) {
  const ruta = rutaDeEnlace(enlace);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-borde-fuerte bg-superficie px-3 py-1">
      <span className="text-texto">{ETIQUETA_DE_ENLACE[enlace.tipo]} enlazado{ruta ? <> · <Link to={ruta} className="font-medium text-accion underline">Abrir</Link></> : null}</span>
      {deshabilitado ? null : <Boton variante="fantasma" onClick={alQuitar}>Quitar enlace</Boton>}
    </div>
  );
}

/** Enlazar el apunte con un pedido o un cliente (tipo e id; el núcleo no guarda una relación con el módulo). */
export function EnlaceDeApunteCampo({ enlace, alCambiar, deshabilitado }: { enlace: EnlaceDeApunte | null; alCambiar: (e: EnlaceDeApunte | null) => void; deshabilitado: boolean }) {
  const yo = useYo();
  const [tipo, setTipo] = useState<TipoNuevo>('');
  const conPedidos = accesoA(yo, 'ordenes') !== null;
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium text-texto">Enlace</span>
      {enlace ? (
        <EnlaceActual enlace={enlace} alQuitar={() => { alCambiar(null); setTipo(''); }} deshabilitado={deshabilitado} />
      ) : deshabilitado ? (
        <p className="text-sm text-texto-suave">Sin enlace.</p>
      ) : (
        <>
          <CampoSelect etiqueta="Enlazar con" value={tipo} onChange={(e) => setTipo(e.target.value as TipoNuevo)}>
            <option value="">Nada</option>
            {conPedidos ? <option value="pedido">Un pedido</option> : null}
            <option value="cliente">Un cliente</option>
          </CampoSelect>
          {tipo ? (
            <SelectorDeRegistro
              key={tipo} etiqueta={tipo === 'pedido' ? 'Pedido' : 'Cliente'} valor={null} buscar={tipo === 'pedido' ? buscarPedidos : buscarClientes}
              placeholder={tipo === 'pedido' ? 'Código del pedido o cliente…' : 'Nombre del cliente…'} textoSinResultados="Nada se parece a eso"
              alCambiar={(o) => { if (o) { alCambiar({ tipo, id: o.id }); setTipo(''); } }}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
