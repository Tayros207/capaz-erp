import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { formatearSoles } from '../../../shared/formato/soles.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { EncabezadoDePagina } from '../../../shared/ui/datos/encabezado-de-pagina.tsx';
import { EstadoVacio } from '../../../shared/ui/estado-vacio.tsx';
import { iniciarRegistro } from '../api.ts';
import { CLAVE_REGISTRO } from '../claves.ts';
import { debeIniciar } from '../logica.ts';
import { useCuentas, usePuedeEditar } from '../use-registro.ts';
import { Catalogo } from './catalogo.tsx';
import { Cobro } from './cobro.tsx';
import { LineasDelMostrador } from './lineas.tsx';
import { agregar, cuentaDelCarrito, type Linea } from './logica.ts';
import type { Venta } from './registrar-venta.ts';
import { VentaHecha } from './venta-hecha.tsx';

/** La primera vez que se usa Finanzas hay que crear sus cuentas: el Mostrador no puede depender de haber entrado antes. */
function usePrepararCuentas(puedeEditar: boolean) {
  const consultas = useQueryClient();
  const cuentas = useCuentas();
  const iniciado = useRef(false);
  useEffect(() => {
    if (iniciado.current || !debeIniciar(cuentas.data?.items, puedeEditar)) return;
    iniciado.current = true;
    void iniciarRegistro().then((r) => (r.ok ? consultas.invalidateQueries({ queryKey: CLAVE_REGISTRO }) : undefined));
  }, [cuentas.data, puedeEditar, consultas]);
}

/** En el celular la cuenta queda debajo de los productos: esta barra la tiene siempre a un toque, con el total. */
function BarraDeLaCuenta({ totalCentimos, alVer }: { totalCentimos: number; alVer: () => void }) {
  return (
    <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex items-center justify-between gap-3 border-t border-borde bg-superficie/95 py-2 pr-20 pl-4 shadow-elevada backdrop-blur md:bottom-0 md:-mx-6 md:pr-24 md:pl-6 lg:hidden">
      <span className="font-titulo text-xl font-semibold whitespace-nowrap tabular-nums">{formatearSoles(totalCentimos)}</span>
      <Boton variante="primario" onClick={alVer}>Ver la cuenta</Boton>
    </div>
  );
}

/** Vender al momento: tocar productos, cobrar (o fiar) e imprimir el ticket. */
export function PantallaMostrador() {
  const puedeEditar = usePuedeEditar();
  const consultas = useQueryClient();
  const [carrito, setCarrito] = useState<Linea[]>([]);
  const [venta, setVenta] = useState<Venta | null>(null);
  // Mientras se anota, ni productos ni líneas se pueden tocar: lo que se agregara no se cobraría.
  const [enviando, setEnviando] = useState(false);
  const cuenta = useRef<HTMLElement>(null);
  usePrepararCuentas(puedeEditar);

  if (!puedeEditar) return <EstadoVacio titulo="No puedes vender desde aquí" descripcion="Pide a quien administra tu empresa el permiso para anotar en Finanzas." icono="aviso" />;
  if (venta) return <VentaHecha venta={venta} alNueva={() => { setVenta(null); setCarrito([]); }} />;

  const cobrada = (v: Venta) => {
    setVenta(v);
    void consultas.invalidateQueries({ queryKey: CLAVE_REGISTRO });
  };
  return (
    <div className="flex flex-col gap-4">
      <EncabezadoDePagina titulo="Mostrador" />
      <div inert={enviando} className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <Catalogo
          alElegir={(p) => setCarrito((c) => agregar(c, p, crypto.randomUUID()))}
          alLibre={() => setCarrito((c) => [...c, { clave: crypto.randomUUID(), productoId: null, descripcion: '', unidad: 'unidad', cantidadMilesimas: 1000, precioUnitarioMilesimas: 0 }])}
        />
        <section ref={cuenta} aria-label="La cuenta" className="flex h-fit min-w-0 scroll-mt-16 flex-col gap-2 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta lg:sticky lg:top-16">
          <h2 className="font-titulo text-lg font-semibold text-texto">La cuenta</h2>
          <LineasDelMostrador carrito={carrito} alCambiar={setCarrito} />
          {carrito.length > 0 ? <Cobro carrito={carrito} alCobrar={cobrada} alEnviar={setEnviando} /> : null}
        </section>
      </div>
      {carrito.length > 0 ? <BarraDeLaCuenta totalCentimos={cuentaDelCarrito(carrito).totalCentimos} alVer={() => cuenta.current?.scrollIntoView({ behavior: 'smooth' })} /> : null}
    </div>
  );
}
