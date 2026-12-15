import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { NOMBRES_DE_BANCO, type CuentaDeProveedorDto, type NumeroDeCuentaDto } from '@capaz/shared';
import { datosOError } from '../../../shared/api/consultas.ts';
import { confirmar } from '../../../shared/ui/confirmar.ts';
import { notificar } from '../../../shared/ui/notificar.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { CargarMas } from '../../../shared/ui/datos/cargar-mas.tsx';
import { EncabezadoDePagina } from '../../../shared/ui/datos/encabezado-de-pagina.tsx';
import { EstadoVacio } from '../../../shared/ui/estado-vacio.tsx';
import { Esqueleto } from '../../../shared/ui/esqueleto.tsx';
import { HojaMotivo } from '../hoja-motivo.tsx';
import { aplicarAccion } from './acciones-de-pagos.ts';
import { desactivarCuentaDeProveedor, listarCuentasDeProveedor, verificarCuentaDeProveedor, verNumeroDeCuenta } from './api.ts';
import { CLAVE_PAGOS } from './claves.ts';
import { HojaCuentaDeProveedor, type CuentaNueva } from './hoja-cuenta-de-proveedor.tsx';
import { HojaNumeroDeCuenta } from './hoja-numero-de-cuenta.tsx';
import { agruparPorProveedor, botonesDeCuenta, TEXTO_CORTO_DE_TIPO, TEXTO_DE_MONEDA } from './logica-cuentas.ts';
import type { PermisosDePagos } from './logica-pagos.ts';
import { InsigniaDeCuenta } from './piezas.tsx';
import { usePermisosDePagos } from './use-pagos.ts';

type Acciones = { verificar: (c: CuentaDeProveedorDto) => void; verNumero: (c: CuentaDeProveedorDto) => void; cambiar: (c: CuentaDeProveedorDto) => void; desactivar: (c: CuentaDeProveedorDto) => void };

function FilaDeCuenta({ c, permisos, a }: { c: CuentaDeProveedorDto; permisos: PermisosDePagos; a: Acciones }) {
  const b = botonesDeCuenta(c, permisos);
  return (
    <li className="flex flex-col gap-2 rounded-control border border-borde bg-superficie p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{NOMBRES_DE_BANCO[c.banco]} ···{c.ultimos4}</p>
        <InsigniaDeCuenta estado={c.estado} />
      </div>
      <p className="text-sm text-texto-suave">{TEXTO_CORTO_DE_TIPO[c.tipoNumero]} · {c.titular} · {TEXTO_DE_MONEDA[c.moneda]}{c.motivoInactivacion ? ` · ${c.motivoInactivacion}` : ''}</p>
      {b.verificar || b.verNumero || b.reemplazar || b.desactivar ? (
        <div className="flex flex-wrap gap-2">
          {b.verificar ? <Boton variante="primario" aria-label={`Verificar la cuenta ${NOMBRES_DE_BANCO[c.banco]} ···${c.ultimos4}`} onClick={() => a.verificar(c)}>Verificar</Boton> : null}
          {b.verNumero ? <Boton aria-label={`Ver el número completo de ${NOMBRES_DE_BANCO[c.banco]} ···${c.ultimos4}`} onClick={() => a.verNumero(c)}>Ver número completo</Boton> : null}
          {b.reemplazar ? <Boton variante="fantasma" onClick={() => a.cambiar(c)}>Cambiar cuenta</Boton> : null}
          {b.desactivar ? <Boton variante="fantasma" onClick={() => a.desactivar(c)}>Desactivar</Boton> : null}
        </div>
      ) : null}
    </li>
  );
}

function Lista({ cuentas, permisos, a }: { cuentas: CuentaDeProveedorDto[]; permisos: PermisosDePagos; a: Acciones }) {
  return (
    <div className="flex flex-col gap-4">
      {agruparPorProveedor(cuentas).map((g) => (
        <section key={g.proveedorId} aria-label={g.proveedorNombre} className="flex flex-col gap-2">
          <h2 className="font-titulo text-base font-semibold">{g.proveedorNombre}</h2>
          <ul className="grid gap-2 lg:grid-cols-2">{g.cuentas.map((c) => <FilaDeCuenta key={c.id} c={c} permisos={permisos} a={a} />)}</ul>
        </section>
      ))}
    </div>
  );
}

function accionesDeCuentas(
  setNueva: (n: CuentaNueva) => void,
  setADesactivar: (c: CuentaDeProveedorDto) => void,
  setNumero: (n: NumeroDeCuentaDto) => void,
): Acciones {
  return {
    verificar: async (c) => {
      const hecho = await aplicarAccion(verificarCuentaDeProveedor(c.id));
      if (hecho) notificar(hecho.datos.reemplazadaId ? 'Cuenta verificada. La anterior quedó inactiva.' : 'Cuenta verificada: ya se puede usar para pagar.', 'exito');
    },
    verNumero: async (c) => {
      const si = await confirmar('Ver el número completo', `Verás el número completo de la cuenta ${NOMBRES_DE_BANCO[c.banco]} ···${c.ultimos4}. Queda registrado quién lo vio y cuándo.`, { textoConfirmar: 'Ver número' });
      if (!si) return;
      const hecho = await aplicarAccion(verNumeroDeCuenta(c.id));
      if (hecho) setNumero(hecho.datos);
    },
    cambiar: (c) => setNueva({ proveedor: { id: c.proveedorId, nombre: c.proveedorNombre }, reemplazaAId: c.id }),
    desactivar: setADesactivar,
  };
}

/** Proveedores con sus cuentas de destino: nueva, verificar, cambiar, desactivar y ver el número completo (queda registrado). */
export function PantallaCuentas() {
  const permisos = usePermisosDePagos();
  const [conInactivas, setConInactivas] = useState(false);
  const [nueva, setNueva] = useState<CuentaNueva>(null);
  const [aDesactivar, setADesactivar] = useState<CuentaDeProveedorDto | null>(null);
  const [numero, setNumero] = useState<NumeroDeCuentaDto | null>(null);
  const lista = useInfiniteQuery({
    queryKey: [...CLAVE_PAGOS, 'cuentas', conInactivas],
    queryFn: async ({ pageParam }) => datosOError(await listarCuentasDeProveedor({ limite: 100, incluirInactivas: conInactivas, ...(pageParam ? { cursor: pageParam } : {}) })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (p) => p.siguiente ?? undefined,
  });

  const acciones = accionesDeCuentas(setNueva, setADesactivar, setNumero);

  if (lista.isPending) return <div aria-busy="true" aria-label="Cargando cuentas" className="flex flex-col gap-2"><Esqueleto className="h-8 w-1/2" /><Esqueleto className="h-24" /></div>;
  const filas = lista.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <div className="flex flex-col gap-4">
      <EncabezadoDePagina
        titulo="Proveedores y cuentas"
        accionPrincipal={permisos.programar ? <Boton variante="primario" icono="mas" onClick={() => setNueva({ proveedor: null, reemplazaAId: null })}>Nueva cuenta</Boton> : undefined}
      />
      <label className="inline-flex min-h-(--alto-control) items-center gap-2 text-sm">
        <input type="checkbox" className="size-5 accent-accion" checked={conInactivas} onChange={(e) => setConInactivas(e.target.checked)} />
        Mostrar también las cuentas inactivas
      </label>
      {lista.isError ? <EstadoVacio titulo="No pudimos cargar las cuentas" descripcion={lista.error.message} icono="caja" accion={<Boton onClick={() => void lista.refetch()}>Reintentar</Boton>} /> : null}
      {!lista.isError && filas.length === 0 ? <EstadoVacio titulo="Todavía no hay cuentas de proveedores" descripcion="Anota la cuenta de un proveedor para poder pagarle desde la bandeja. Otra persona la verifica antes de usarla." icono="caja" /> : <Lista cuentas={filas} permisos={permisos} a={acciones} />}
      <CargarMas cursor={lista.hasNextPage ? (lista.data?.pages.at(-1)?.siguiente ?? null) : null} cargando={lista.isFetchingNextPage} onCargar={() => void lista.fetchNextPage()} resumen={`Mostrando ${filas.length}`} />
      <HojaCuentaDeProveedor nueva={nueva} alCerrar={() => setNueva(null)} />
      <HojaNumeroDeCuenta numero={numero} alCerrar={() => setNumero(null)} />
      <HojaMotivo
        abierto={aDesactivar !== null}
        titulo={aDesactivar ? `Desactivar ${NOMBRES_DE_BANCO[aDesactivar.banco]} ···${aDesactivar.ultimos4}` : 'Desactivar cuenta'}
        etiqueta="Motivo para desactivarla"
        textoEnviar="Desactivar"
        alEnviar={async (motivo) => (aDesactivar ? (await aplicarAccion(desactivarCuentaDeProveedor(aDesactivar.id, motivo))) !== null : false)}
        alCerrar={() => setADesactivar(null)}
      />
    </div>
  );
}
