import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Boton } from '../../shared/ui/boton.tsx';
import { Campo } from '../../shared/ui/campo.tsx';
import { CampoCantidad } from '../../shared/ui/campo-cantidad.tsx';
import { CampoDeMilesimas } from '../../shared/ui/campo-milesimas.tsx';
import { CampoSelect } from '../../shared/ui/campo-select.tsx';
import { CampoUnidad } from '../../shared/ui/campo-unidad.tsx';
import { SelectorDeRegistro } from '../../shared/ui/selector-de-registro.tsx';
import { formatearCantidad } from '../../shared/formato/milesimas.ts';
import { buscarClientes, datosOError } from '../clientes/api.ts';
import { listarUnidades } from './api-ampliados.ts';
import { buscarProductos } from './api.ts';
import { CLAVE_PRODUCTOS } from './claves.ts';
import { milesimasATexto } from './logica.ts';
import { MONEDA_EN_PALABRAS, PRESENTACIONES_COMUNES, unidadDelFormulario, type ErroresDePrecio, type FormularioDePrecio, type Moneda } from './logica-precios.ts';

export type CambiarPrecio = (cambios: Partial<FormularioDePrecio>) => void;
type Props = { f: FormularioDePrecio; errores: ErroresDePrecio; cambiar: CambiarPrecio };

const OTRA = '__otra__';

/** Elige el producto o servicio; si no está en el catálogo, lo crea aquí mismo. */
export function CampoDeProducto({ f, errores, cambiar }: Props) {
  const unidades = useRef(new Map<string, string>());
  const nuevo = f.productoNuevo;
  async function buscar(texto: string) {
    const { items } = datosOError(await buscarProductos(texto));
    return items.map((p) => {
      unidades.current.set(p.id, p.unidad);
      return { id: p.id, nombre: p.nombre, detalle: `Por ${p.unidad}` };
    });
  }
  if (!nuevo) {
    return (
      <SelectorDeRegistro
        etiqueta="Producto o servicio"
        valor={f.producto ? { id: f.producto.id, nombre: f.producto.nombre } : null}
        buscar={buscar}
        error={errores.producto}
        textoSinResultados="No está en tu catálogo"
        textoCrear="Crear"
        alCrear={(nombre) => cambiar({ producto: null, productoNuevo: { nombre, tipo: 'producto', unidad: '' }, presentacion: '', contenidoMilesimas: null })}
        alCambiar={(o) => cambiar({ producto: o ? { id: o.id, nombre: o.nombre, unidad: unidades.current.get(o.id) ?? 'unidad' } : null, presentacion: '', contenidoMilesimas: null })}
      />
    );
  }
  const poner = (c: Partial<typeof nuevo>) => cambiar({ productoNuevo: { ...nuevo, ...c } });
  return (
    <fieldset className="grid gap-3 rounded-control border border-borde p-3 sm:grid-cols-2">
      <legend className="px-1 text-sm font-medium text-texto-suave">Nuevo en tu catálogo</legend>
      <div className="sm:col-span-2"><Campo etiqueta="Nombre" maxLength={200} value={nuevo.nombre} error={errores.producto} onChange={(e) => poner({ nombre: e.target.value })} /></div>
      <CampoSelect etiqueta="Qué es" value={nuevo.tipo} onChange={(e) => poner({ tipo: e.target.value === 'servicio' ? 'servicio' : 'producto' })}>
        <option value="producto">Producto o insumo</option>
        <option value="servicio">Servicio</option>
      </CampoSelect>
      <CampoUnidad etiqueta="En qué lo cuentas" textoVacio="Elige…" valor={nuevo.unidad} error={errores.unidad} alCambiar={(unidad) => poner({ unidad })} />
      <div><Boton variante="fantasma" onClick={() => cambiar({ productoNuevo: null })}>Buscar otro</Boton></div>
    </fieldset>
  );
}

/** Elige el proveedor; si todavía no está en los contactos, lo crea aquí mismo. */
export function CampoDeProveedor({ f, errores, cambiar }: Props) {
  if (f.proveedorNuevo !== null) {
    return (
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1"><Campo etiqueta="Proveedor nuevo" maxLength={200} value={f.proveedorNuevo} error={errores.proveedor} onChange={(e) => cambiar({ proveedorNuevo: e.target.value })} /></div>
        <Boton variante="fantasma" onClick={() => cambiar({ proveedorNuevo: null })}>Buscar otro</Boton>
      </div>
    );
  }
  return (
    <SelectorDeRegistro
      etiqueta="Proveedor"
      valor={f.proveedor}
      buscar={async (texto) => datosOError(await buscarClientes(texto, 8)).items.map((c) => ({ id: c.id, nombre: c.nombre }))}
      error={errores.proveedor}
      textoSinResultados="Ningún contacto se parece a eso"
      textoCrear="Crear proveedor"
      alCrear={(nombre) => cambiar({ proveedor: null, proveedorNuevo: nombre })}
      alCambiar={(o) => cambiar({ proveedor: o ? { id: o.id, nombre: o.nombre } : null })}
    />
  );
}

/** Cómo lo vende: suelto, en una presentación de la ficha del producto, en una de costumbre o en otra. */
export function CamposDePresentacion({ f, errores, cambiar }: Props) {
  const base = unidadDelFormulario(f);
  const id = f.producto?.id;
  const deLaFicha = useQuery({ queryKey: [...CLAVE_PRODUCTOS, 'unidades', id], queryFn: async () => datosOError(await listarUnidades(id!)).items, enabled: !!id });
  const propias = (deLaFicha.data ?? []).map((u) => ({ nombre: u.unidad, contenidoMilesimas: u.factorMilesimas as number | null }));
  const opciones = [...propias, ...PRESENTACIONES_COMUNES.filter((c) => c.nombre !== base.toLowerCase() && !propias.some((p) => p.nombre === c.nombre))];
  const [escribiendo, setEscribiendo] = useState(() => f.presentacion !== '' && !PRESENTACIONES_COMUNES.some((c) => c.nombre === f.presentacion));
  const conocida = opciones.find((o) => o.nombre === f.presentacion);
  const otra = escribiendo && !conocida;

  function elegir(valor: string) {
    setEscribiendo(valor === OTRA);
    if (valor === OTRA) return cambiar({ presentacion: '', contenidoMilesimas: null });
    cambiar({ presentacion: valor, contenidoMilesimas: opciones.find((o) => o.nombre === valor)?.contenidoMilesimas ?? null });
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <CampoSelect etiqueta="Cómo lo venden" value={otra ? OTRA : f.presentacion} onChange={(e) => elegir(e.target.value)}>
        <option value="">Por {base}</option>
        {opciones.map((o) => (
          <option key={o.nombre} value={o.nombre}>{o.contenidoMilesimas ? `${o.nombre} (${formatearCantidad(o.contenidoMilesimas)})` : o.nombre}</option>
        ))}
        <option value={OTRA}>Otra…</option>
      </CampoSelect>
      {otra ? <Campo etiqueta="Nombre de la presentación" maxLength={30} value={f.presentacion} onChange={(e) => cambiar({ presentacion: e.target.value })} /> : null}
      {f.presentacion !== '' || otra ? <CampoCantidad etiqueta={`Cuánto trae (en ${base})`} unidad={base} valor={f.contenidoMilesimas} error={errores.contenido} alCambiar={(contenidoMilesimas) => cambiar({ contenidoMilesimas })} /> : null}
    </div>
  );
}

/** Precio, moneda, IGV, desde cuándo y los datos opcionales del proveedor. */
export function CamposDeImporte({ f, errores, cambiar }: Props) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <CampoDeMilesimas etiqueta="Precio" prefijo={f.moneda === 'PEN' ? 'S/' : f.moneda === 'USD' ? '$' : '€'} textoDe={milesimasATexto} mensajeInvalido="Escribe un precio válido, por ejemplo 12.50." valor={f.precioMilesimas} error={errores.precio} alCambiar={(precioMilesimas) => cambiar({ precioMilesimas })} />
      <CampoSelect etiqueta="Moneda" value={f.moneda} onChange={(e) => cambiar({ moneda: e.target.value as Moneda })}>
        {(Object.keys(MONEDA_EN_PALABRAS) as Moneda[]).map((m) => <option key={m} value={m}>{MONEDA_EN_PALABRAS[m]}</option>)}
      </CampoSelect>
      <CampoSelect etiqueta="IGV" value={f.incluyeIgv ? 'si' : 'no'} onChange={(e) => cambiar({ incluyeIgv: e.target.value === 'si' })}>
        <option value="si">El precio ya incluye IGV</option>
        <option value="no">El precio es sin IGV</option>
      </CampoSelect>
      <Campo etiqueta="Rige desde" type="date" value={f.vigenteDesde} ayuda="Vacío = hoy." onChange={(e) => cambiar({ vigenteDesde: e.target.value })} />
      <CampoCantidad etiqueta="Desde cuántos (opcional)" valor={f.cantidadMinimaMilesimas} ayuda="Para precios por volumen." alCambiar={(cantidadMinimaMilesimas) => cambiar({ cantidadMinimaMilesimas })} />
      <Campo etiqueta="Código del proveedor (opcional)" maxLength={60} value={f.codigoProveedor} onChange={(e) => cambiar({ codigoProveedor: e.target.value })} />
      <div className="sm:col-span-2"><Campo etiqueta="Nota (opcional)" maxLength={500} value={f.nota} onChange={(e) => cambiar({ nota: e.target.value })} /></div>
    </div>
  );
}
