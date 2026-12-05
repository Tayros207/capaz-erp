import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { formatearSoles, type DeudaDto, type MovimientoDto } from '@capaz/shared';
import { datosOError } from '../../../shared/api/consultas.ts';
import { accesoA } from '../../../shared/sesion/acceso.ts';
import { useYo } from '../../../shared/sesion/use-yo.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { Cifra, GrupoDeCifras } from '../../../shared/ui/cifra.tsx';
import { EncabezadoDePagina } from '../../../shared/ui/datos/encabezado-de-pagina.tsx';
import { Esqueleto } from '../../../shared/ui/esqueleto.tsx';
import { EstadoVacio } from '../../../shared/ui/estado-vacio.tsx';
import { notificar } from '../../../shared/ui/notificar.ts';
import { buscarTrabajos, listarDeudas, listarMovimientos } from '../api.ts';
import { diaEnZona } from '../logica.ts';
import { deudaConTrabajo, idsDePedidos, movimientoConTrabajo, pedidoDeLaDeuda } from '../logica-trabajos.ts';
import { rangoDelMes, resumirMes, type Parte } from './logica.ts';

const PAGINAS = 20;

/** Todas las páginas (hasta 2,000 filas); `completo` en falso avisa de que quedó algo fuera. */
async function todas<T>(pedir: (cursor?: string) => Promise<{ items: T[]; siguiente: string | null }>): Promise<{ items: T[]; completo: boolean }> {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < PAGINAS; i++) {
    const p = await pedir(cursor);
    items.push(...p.items);
    if (!p.siguiente) return { items, completo: true };
    cursor = p.siguiente;
  }
  return { items, completo: false };
}

async function cargarMes(mes: string) {
  const { desde, hasta } = rangoDelMes(mes);
  const movimientos = await todas<MovimientoDto>(async (cursor) => datosOError(await listarMovimientos({ desde, hasta, estado: 'activos', limite: 100, ...(cursor && { cursor }) })));
  const abiertas = (tipo: 'por_cobrar' | 'por_pagar') => todas<DeudaDto>(async (cursor) => datosOError(await listarDeudas({ tipo, estado: 'abiertas', limite: 100, ...(cursor && { cursor }) })));
  const [cobrar, pagar] = await Promise.all([abiertas('por_cobrar'), abiertas('por_pagar')]);
  const deudas = [...cobrar.items, ...pagar.items];
  // El nombre del trabajo sale de Pedidos; sin ese permiso queda el concepto de siempre.
  const trabajos = await buscarTrabajos(idsDePedidos([...movimientos.items.map((m) => m.deudaPedidoId), ...deudas.map(pedidoDeLaDeuda)]));
  return {
    movimientos: movimientos.items.map((m) => movimientoConTrabajo(m, trabajos)),
    deudas: deudas.map((d) => deudaConTrabajo(d, trabajos)),
    completo: movimientos.completo && cobrar.completo && pagar.completo,
  };
}

/** El generador de Excel se descarga recién al pedir el archivo. */
async function descargarExcel(datos: Datos, mes: string, empresa: string): Promise<void> {
  try {
    const [{ descargarLibro }, { hojasDelMes }] = await Promise.all([import('../../../shared/formato/xlsx/libro.ts'), import('./hojas.ts')]);
    descargarLibro(`contador-${mes}.xlsx`, hojasDelMes({ ...datos, empresa, mes }));
  } catch {
    notificar('No pudimos preparar el Excel. Vuelve a intentarlo.', 'error');
  }
}

function Lista({ titulo, partes }: { titulo: string; partes: Parte[] }) {
  if (partes.length === 0) return null;
  return (
    <section className="flex flex-col gap-1 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <h2 className="font-titulo font-semibold text-texto">{titulo}</h2>
      <ul className="flex list-none flex-col divide-y divide-borde p-0">
        {partes.map((p) => <li key={p.nombre} className="flex justify-between gap-3 py-1.5 text-sm"><span className="min-w-0 break-words">{p.nombre}</span><span className="font-medium whitespace-nowrap tabular-nums">{formatearSoles(p.centimos)}</span></li>)}
      </ul>
    </section>
  );
}

type Datos = Awaited<ReturnType<typeof cargarMes>>;

function Contenido({ datos, mes, empresa }: { datos: Datos; mes: string; empresa: string }) {
  const r = resumirMes(datos.movimientos);
  const debenCentimos = datos.deudas.filter((d) => d.tipo === 'por_cobrar').reduce((s, d) => s + d.saldoCentimos, 0);
  const debesCentimos = datos.deudas.filter((d) => d.tipo === 'por_pagar').reduce((s, d) => s + d.saldoCentimos, 0);
  return (
    <>
      {datos.completo ? null : <p role="alert" className="text-sm text-aviso">Hay más de 2,000 filas: la descarga no está completa.</p>}
      <GrupoDeCifras etiqueta="El mes en cifras">
        <Cifra etiqueta="Entró" valor={formatearSoles(r.ingresosCentimos)} tono="exito" />
        <Cifra etiqueta="Salió" valor={formatearSoles(r.egresosCentimos)} tono="aviso" />
        <Cifra etiqueta="Quedó" valor={formatearSoles(r.resultadoCentimos)} tono={r.resultadoCentimos < 0 ? 'peligro' : 'neutro'} />
      </GrupoDeCifras>
      <div>
        <Boton variante="primario" tamano="grande" disabled={datos.movimientos.length === 0 && datos.deudas.length === 0} onClick={() => void descargarExcel(datos, mes, empresa)}>
          <Download aria-hidden className="size-4" />Descargar el Excel del mes
        </Boton>
      </div>
      <p className="text-sm text-texto-suave">Hoy te deben {formatearSoles(debenCentimos)} y debes {formatearSoles(debesCentimos)}. El Excel trae una hoja para el resumen, otra para los movimientos y otras para lo que te deben y lo que debes.</p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Lista titulo="De dónde entró" partes={r.ingresos} />
        <Lista titulo="En qué se gastó" partes={r.egresos} />
        <Lista titulo="Cómo te pagaron" partes={r.medios} />
      </div>
    </>
  );
}

/** El resumen del mes para entregar al contador. Es lo anotado en Finanzas: no reemplaza a los comprobantes. */
export function PantallaContador() {
  const yo = useYo();
  const ve = !!yo && accesoA(yo, 'registro') !== null;
  const [mes, setMes] = useState(() => {
    // Se empieza en el mes anterior: es el que el contador suele pedir.
    const [a, m] = diaEnZona(new Date()).split('-').map(Number) as [number, number];
    return new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 7);
  });
  const q = useQuery({ queryKey: ['registro', 'contador', mes], queryFn: () => cargarMes(mes), enabled: ve && /^\d{4}-\d{2}$/.test(mes) });
  if (!ve) return <EstadoVacio titulo="No tienes acceso a Finanzas" descripcion="Pide a quien administra tu empresa el permiso." icono="aviso" />;
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <EncabezadoDePagina titulo="Para tu contador" />
      <div className="max-w-xs"><Campo etiqueta="Mes" type="month" value={mes} onChange={(e) => setMes(e.target.value)} /></div>
      {q.isPending ? <div aria-busy="true" aria-label="Cargando el mes" className="flex flex-col gap-2"><Esqueleto className="h-24" /><Esqueleto className="h-24" /></div> : null}
      {q.isError ? <EstadoVacio titulo="No pudimos cargar el mes" descripcion={q.error.message} icono="caja" accion={<Boton onClick={() => void q.refetch()}>Reintentar</Boton>} /> : null}
      {q.data ? <Contenido datos={q.data} mes={mes} empresa={yo?.empresa?.nombre ?? ''} /> : null}
      <p className="text-xs text-texto-suave">Son los cobros y pagos anotados en Capaz. No reemplaza tus boletas, facturas ni libros contables.</p>
    </div>
  );
}
