import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { PrecioDeProveedorDto } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { confirmar } from '../../shared/ui/confirmar.ts';
import { HojaInferior } from '../../shared/ui/hoja-inferior.tsx';
import { notificar } from '../../shared/ui/notificar.ts';
import { crearCliente } from '../clientes/api.ts';
import { anotarPrecioDeProveedor, anularPrecioDeProveedor } from './api-precios.ts';
import { crearProducto } from './api.ts';
import { CampoDeProducto, CampoDeProveedor, CamposDeImporte, CamposDePresentacion, type CambiarPrecio } from './campos-de-precio.tsx';
import { CLAVE_PRODUCTOS } from './claves.ts';
import {
  argumentosDePrecio,
  AVISO_DE_RESULTADO,
  FORMULARIO_DE_PRECIO_VACIO,
  formularioDesdePrecio,
  validarPrecio,
  type ErroresDePrecio,
  type FormularioDePrecio,
} from './logica-precios.ts';

/** Qué se abre: un precio nuevo (con el producto ya puesto si viene de su ficha) o uno anotado, para cambiarlo. */
export type AperturaDePrecio = { precio: PrecioDeProveedorDto } | { producto: FormularioDePrecio['producto'] };

type Ids = { productoId: string; proveedorId: string } | { fallo: string };

/** Crea lo que se escribió al vuelo y lo deja elegido, así un segundo intento no lo crea dos veces. */
async function asegurarRegistros(f: FormularioDePrecio, cambiar: CambiarPrecio): Promise<Ids> {
  let producto = f.producto;
  if (!producto) {
    const n = f.productoNuevo!;
    const r = await crearProducto({ nombre: n.nombre.trim(), tipo: n.tipo, unidad: n.unidad.trim() });
    if (!(r.ok && 'datos' in r)) return { fallo: 'error' in r ? r.error.mensaje : 'No se pudo crear el producto.' };
    producto = { id: r.datos.id, nombre: r.datos.nombre, unidad: r.datos.unidad };
    cambiar({ producto, productoNuevo: null });
  }
  let proveedor = f.proveedor;
  if (!proveedor) {
    const r = await crearCliente({ nombre: f.proveedorNuevo!.trim(), tipo: 'proveedor', clase: 'empresa' });
    if (!(r.ok && 'datos' in r)) return { fallo: 'error' in r ? r.error.mensaje : 'No se pudo crear el proveedor.' };
    proveedor = { id: r.datos.id, nombre: r.datos.nombre };
    cambiar({ proveedor, proveedorNuevo: null });
  }
  return { productoId: producto.id, proveedorId: proveedor.id };
}

function usePrecio(apertura: AperturaDePrecio, alCerrar: () => void) {
  const consultas = useQueryClient();
  const [f, setF] = useState<FormularioDePrecio>(() => ('precio' in apertura ? formularioDesdePrecio(apertura.precio) : { ...FORMULARIO_DE_PRECIO_VACIO, producto: apertura.producto }));
  const [errores, setErrores] = useState<ErroresDePrecio>({});
  const [aviso, setAviso] = useState<string | undefined>();
  const [guardando, setGuardando] = useState(false);
  const cambiar: CambiarPrecio = (c) => setF((a) => ({ ...a, ...c }));

  const terminar = async (mensaje: string) => {
    await consultas.invalidateQueries({ queryKey: CLAVE_PRODUCTOS });
    notificar(mensaje, 'exito');
    alCerrar();
  };

  async function guardar() {
    const e = validarPrecio(f);
    setErrores(e);
    if (Object.keys(e).length > 0) return;
    setGuardando(true);
    setAviso(undefined);
    const ids = await asegurarRegistros(f, cambiar);
    if ('fallo' in ids) {
      setGuardando(false);
      return setAviso(ids.fallo);
    }
    const r = await anotarPrecioDeProveedor(argumentosDePrecio(f, ids.productoId, ids.proveedorId));
    setGuardando(false);
    if (r.ok && 'datos' in r) return terminar(AVISO_DE_RESULTADO[r.datos.resultado]);
    if ('error' in r) setAviso(r.error.mensaje);
  }

  async function anular(id: string) {
    if (!(await confirmar('Anular precio', 'Úsalo si se anotó mal. Queda en el historial y vuelve a regir el anterior.', { textoConfirmar: 'Anular', peligroso: true }))) return;
    const r = await anularPrecioDeProveedor(id);
    if (r.ok) return terminar('Precio anulado.');
    if ('error' in r) setAviso(r.error.mensaje);
  }

  return { f, errores, aviso, guardando, cambiar, guardar, anular };
}

function Contenido({ apertura, alCerrar }: { apertura: AperturaDePrecio; alCerrar: () => void }) {
  const p = usePrecio(apertura, alCerrar);
  const existente = 'precio' in apertura ? apertura.precio : null;
  const fijo = existente !== null || ('producto' in apertura && apertura.producto !== null);
  const campos = { f: p.f, errores: p.errores, cambiar: p.cambiar };
  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(ev) => { ev.preventDefault(); void p.guardar(); }}>
      {fijo ? <p className="font-medium text-texto">{p.f.producto?.nombre}</p> : <CampoDeProducto {...campos} />}
      {existente ? <p className="text-sm text-texto-suave">Proveedor: {existente.proveedorNombre}</p> : <CampoDeProveedor {...campos} />}
      {existente?.estado === 'anterior' ? <p className="text-sm text-aviso">Este precio ya no rige. Si lo guardas, vuelve a ser el vigente desde hoy.</p> : null}
      <CamposDePresentacion key={p.f.producto?.id ?? 'sin-producto'} {...campos} />
      <CamposDeImporte {...campos} />
      {p.aviso ? <p role="alert" className="text-sm font-medium text-peligro">{p.aviso}</p> : null}
      <div className="flex flex-wrap justify-end gap-2">
        {existente ? <Boton variante="peligro" onClick={() => void p.anular(existente.id)}>Anular este precio</Boton> : null}
        <Boton variante="fantasma" onClick={alCerrar}>Cancelar</Boton>
        <Boton type="submit" variante="primario" cargando={p.guardando}>{existente ? 'Guardar cambio' : 'Anotar precio'}</Boton>
      </div>
    </form>
  );
}

/** Hoja para anotar, cambiar o anular el precio de un proveedor. `apertura` nula = cerrada. */
export function HojaPrecio({ apertura, alCerrar }: { apertura: AperturaDePrecio | null; alCerrar: () => void }) {
  return (
    <HojaInferior abierto={apertura !== null} alCerrar={alCerrar} titulo={apertura && 'precio' in apertura ? 'Cambiar precio' : 'Anotar precio de proveedor'}>
      {apertura ? <Contenido apertura={apertura} alCerrar={alCerrar} /> : null}
    </HojaInferior>
  );
}
